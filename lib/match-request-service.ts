import { sql } from '@/lib/db'
import { log } from '@/utils/logger'
import { createNotificationInternal as createNotification } from '@/lib/notification-service'
import { reportIncident } from '@/lib/report-incident'
import { trackProductEvent } from '@/lib/product-events'
import { sendMemberActivityEmail } from '@/lib/member-activity-email'

/**
 * Match rules shared by the site and the agent server. The caller must have authenticated the
 * acting member: this module is server-only and never exposed as an action.
 */
export async function storeMatchRequest (
  requesterId: string,
  receiverId: string,
  context: { type?: string; source?: string } | undefined,
  computeScore: () => Promise<number | null>
) {
  if (requesterId === receiverId) return { success: false, error: "Vous ne pouvez pas vous matcher vous-même." }
  // Check if receiver exists
  const receiverExists = await sql`SELECT 1 FROM users WHERE id = ${receiverId} LIMIT 1`
  if (receiverExists.length === 0) {
    return { success: false, error: "L'utilisateur cible n'existe pas." }
  }
  try {
    const [blocked, recentRequestCount] = await Promise.all([
      sql`
        SELECT 1 FROM user_blocks
        WHERE (blocker_id = ${requesterId} AND blocked_id = ${receiverId})
           OR (blocker_id = ${receiverId} AND blocked_id = ${requesterId})
        LIMIT 1
      `,
      sql`
        SELECT COUNT(*)::int AS count
        FROM user_matches
        WHERE user_id_1 = ${requesterId}
          AND created_at >= NOW() - INTERVAL '1 hour'
      `
    ])
    if (blocked.length > 0) {
      return { success: false, error: "Cette interaction n'est pas disponible." }
    }
    if (Number(recentRequestCount[0]?.count || 0) >= 20) {
      return { success: false, error: "Trop de demandes rapprochées. Réessayez un peu plus tard." }
    }

    // Check if a match already exists (in either direction)
    const existing = await sql`
      SELECT * FROM user_matches
      WHERE (user_id_1 = ${requesterId} AND user_id_2 = ${receiverId})
         OR (user_id_1 = ${receiverId} AND user_id_2 = ${requesterId})
    `
    let matchId = existing[0]?.id as string | undefined
    if (existing.length > 0) {
      const status = existing[0].status
      const pendingIsActive = status === "pending" && (
        !existing[0].expires_at || new Date(existing[0].expires_at).getTime() > Date.now()
      )
      if (pendingIsActive) return { success: false, error: "Demande déjà envoyée." }
      if (status === "accepted") return { success: false, error: "Vous êtes déjà en match." }
      if (status === 'rejected' && new Date(existing[0].updated_at).getTime() > Date.now() - 30 * 24 * 60 * 60 * 1000) {
        return { success: false, error: "Cette demande pourra être renouvelée plus tard." }
      }
    }
    const matchScore = await computeScore()
    const safeContext = {
      type: typeof context?.type === 'string' ? context.type.slice(0, 40) : 'profile',
      source: typeof context?.source === 'string' ? context.source.slice(0, 40) : 'community'
    }
    if (existing.length > 0) {
      await sql`
        UPDATE user_matches
        SET user_id_1 = ${requesterId}, user_id_2 = ${receiverId}, status = 'pending',
            accepted_at = NULL, responded_at = NULL,
            expires_at = CURRENT_TIMESTAMP + INTERVAL '30 days',
            context = ${JSON.stringify(safeContext)}::jsonb,
            updated_at = CURRENT_TIMESTAMP, match_score = ${matchScore}
        WHERE id = ${existing[0].id}
      `
    } else {
      const [createdMatch] = await sql`
        INSERT INTO user_matches (
          user_id_1, user_id_2, status, match_score, expires_at, context
        ) VALUES (
          ${requesterId}, ${receiverId}, 'pending', ${matchScore},
          CURRENT_TIMESTAMP + INTERVAL '30 days', ${JSON.stringify(safeContext)}::jsonb
        )
        RETURNING id
      `
      matchId = createdMatch?.id
    }
    // Send notification to receiver
    await createNotification({
      userId: receiverId,
      type: 'match_request',
      title: 'Nouvelle demande de match',
      description: 'Vous avez reçu une nouvelle demande de match.',
      link: '/matches',
    })
    await sendMemberActivityEmail({
      recipientId: receiverId,
      purpose: 'match_alert',
      notificationKey: `match-request:${matchId || `${requesterId}:${receiverId}`}`,
      subject: 'Nouvelle notification sur votre compte',
      text: 'Une nouvelle demande de contact vous attend. Connectez-vous pour y répondre.',
      path: '/matches'
    })
    await trackProductEvent({
      eventName: 'match_request_sent',
      userId: requesterId,
      subjectId: receiverId,
      metadata: { context_type: safeContext.type, source: safeContext.source }
    })
    log('info', 'Match request stored', { operation: 'sendMatchRequest' })
    return { success: true }
  } catch (error) {
    log('error', 'Match request failed', {
      operation: 'sendMatchRequest',
      errorName: error instanceof Error ? error.name : 'UnknownError'
    })
    return { success: false, error: "Erreur lors de l'envoi de la demande." }
  }
}

/** Tells the member why a request can no longer be answered. Never throws. */
async function explainUnavailableRequest(requesterId: string, receiverId: string) {
  const [request] = await sql`
    SELECT status, (expires_at IS NOT NULL AND expires_at <= NOW()) AS expired
    FROM user_matches
    WHERE user_id_1 = ${requesterId} AND user_id_2 = ${receiverId}
    LIMIT 1
  `.catch(() => [])
  if (request?.status === 'accepted') return 'Vous êtes déjà en match avec ce membre.'
  if (request?.status === 'rejected') return 'Cette demande a déjà été refusée.'
  if (request?.expired) return 'Cette demande a expiré après 30 jours. Vous pouvez envoyer une nouvelle demande depuis la fiche du membre.'
  return "Cette demande n'est plus disponible."
}

// Accept a match request (receiver accepts request from requester)
export async function storeMatchAcceptance(requesterId: string, receiverId: string) {
  try {
    const result = await sql.query<Array<{ conversation_id: string }>>(
      `
        WITH accepted_match AS (
          UPDATE user_matches
          SET status = 'accepted', accepted_at = CURRENT_TIMESTAMP,
              responded_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
          WHERE user_id_1 = $1 AND user_id_2 = $2 AND status = 'pending'
            AND (expires_at IS NULL OR expires_at > NOW())
            AND NOT EXISTS (
              SELECT 1 FROM user_blocks
              WHERE (blocker_id = $1 AND blocked_id = $2)
                 OR (blocker_id = $2 AND blocked_id = $1)
            )
          RETURNING id
        ),
        existing_conversation AS (
          SELECT c.id
          FROM conversations c
          WHERE EXISTS (SELECT 1 FROM accepted_match)
            AND EXISTS (
              SELECT 1 FROM conversation_participants cp
              WHERE cp.conversation_id = c.id AND cp.user_id = $1
            )
            AND EXISTS (
              SELECT 1 FROM conversation_participants cp
              WHERE cp.conversation_id = c.id AND cp.user_id = $2
            )
            AND (SELECT COUNT(*) FROM conversation_participants cp WHERE cp.conversation_id = c.id) = 2
          LIMIT 1
        ),
        created_conversation AS (
          INSERT INTO conversations (created_at, updated_at)
          SELECT CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
          WHERE EXISTS (SELECT 1 FROM accepted_match)
            AND NOT EXISTS (SELECT 1 FROM existing_conversation)
          RETURNING id
        ),
        selected_conversation AS (
          SELECT id FROM existing_conversation
          UNION ALL
          SELECT id FROM created_conversation
          LIMIT 1
        ),
        inserted_participants AS (
          INSERT INTO conversation_participants (conversation_id, user_id)
          SELECT id, $1 FROM selected_conversation
          UNION ALL
          SELECT id, $2 FROM selected_conversation
          ON CONFLICT (conversation_id, user_id) DO NOTHING
          RETURNING conversation_id
        )
        SELECT id AS conversation_id FROM selected_conversation
      `,
      [requesterId, receiverId]
    )
    const conversationId = result[0]?.conversation_id
    if (!conversationId) {
      reportIncident({ kind: 'business', severity: 'P3', title: 'Acceptation de match sans effet · demande indisponible', route: 'acceptMatchRequest', memberId: receiverId })
      return { success: false, code: 'not_pending' as const, error: await explainUnavailableRequest(requesterId, receiverId) }
    }
    // The match is already saved: a failing side effect must not be reported as a failed acceptance.
    const effects = await Promise.allSettled([
      createNotification({
        userId: requesterId,
        type: 'match_accepted',
        title: 'Votre demande de match a été acceptée',
        description: 'Votre demande de match a été acceptée !',
        link: `/messages/${conversationId}`,
      }),
      sendMemberActivityEmail({
        recipientId: requesterId,
        purpose: 'match_alert',
        notificationKey: `match-accepted:${conversationId}`,
        subject: 'Nouvelle notification sur votre compte',
        text: 'Votre demande de contact a été acceptée. Connectez-vous pour continuer l’échange.',
        path: `/messages/${conversationId}`
      }),
      trackProductEvent({
        eventName: 'match_accepted',
        userId: receiverId,
        subjectId: requesterId,
        metadata: { surface: 'matches' }
      })
    ])
    for (const effect of effects) {
      if (effect.status === 'rejected') {
        log('error', 'Match acceptance side effect failed', {
          operation: 'acceptMatchRequest',
          errorName: effect.reason instanceof Error ? effect.reason.name : 'UnknownError'
        })
      }
    }
    return { success: true, conversationId }
  } catch (error) {
    log('error', 'Match acceptance failed', {
      operation: 'acceptMatchRequest',
      errorName: error instanceof Error ? error.name : 'UnknownError'
    })
    return { success: false, error: "Erreur lors de l'acceptation. Réessayez dans un instant." }
  }
}

// Decline a match request (receiver declines request from requester)
export async function storeMatchRefusal(requesterId: string, receiverId: string) {
  try {
    const result = await sql`
      UPDATE user_matches
      SET status = 'rejected', accepted_at = NULL, responded_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
      WHERE user_id_1 = ${requesterId} AND user_id_2 = ${receiverId} AND status = 'pending'
        AND (expires_at IS NULL OR expires_at > NOW())
      RETURNING id
    `
    if (result.length === 0) {
      reportIncident({ kind: 'business', severity: 'P3', title: 'Refus de match sans effet · demande indisponible', route: 'declineMatchRequest', memberId: receiverId })
      return { success: false, code: 'not_pending' as const, error: await explainUnavailableRequest(requesterId, receiverId) }
    }
    return { success: true }
  } catch (error) {
    log('error', 'Match decline failed', {
      operation: 'declineMatchRequest',
      errorName: error instanceof Error ? error.name : 'UnknownError'
    })
    return { success: false, error: "Erreur lors du refus. Réessayez dans un instant." }
  }
}
