import { sql } from '@/lib/db'
import { log } from '@/utils/logger'
import { createNotificationInternal as createNotification } from '@/lib/notification-service'
import { trackProductEvents, type ProductEventInput } from '@/lib/product-events'
import { createModerationCase, evaluateMessageModeration } from '@/lib/moderation-case-service'
import { enforceMemberContent } from '@/lib/content-safety-service'
import { sendMemberActivityEmail } from '@/lib/member-activity-email'
import type { MessageAttachmentInput } from '@/lib/validation'

const CONTACT_SAFETY_EXPLANATION = 'Pour votre sécurité, les coordonnées et moyens de contact externes ne peuvent pas être partagés. Poursuivez votre échange dans LHR.'

function isContactSafetyError(error: unknown): error is Error & { code: string } {
  return error instanceof Error && 'code' in error && error.code === 'OFF_PLATFORM_CONTACT_BLOCKED'
}

/**
 * Stores and announces a message with every member rule: participant, accepted match, blocks,
 * restriction, contact safety and moderation. The caller must have authenticated `senderId`:
 * this module is server-only and never exposed as an action.
 */
export async function deliverMemberMessage ({ conversationId, senderId, content: messageContent, attachments: messageAttachments }: {
  conversationId: string
  senderId: string
  content: string
  attachments: MessageAttachmentInput[]
}) {
  // Verify that the sender is a participant in this conversation
  const participantRows = await sql.query(
    `SELECT u.messaging_restricted_until
     FROM conversation_participants cp
     JOIN users u ON u.id = cp.user_id
     WHERE cp.conversation_id = $1 AND cp.user_id = $2`,
    [conversationId, senderId]
  )
  const [participant] = participantRows

  if (!participant) {
  log('warn', 'Access denied sending message', { conversationId, senderId })
  throw new Error('Access denied: You are not a participant in this conversation')
  }

  if (
    participant.messaging_restricted_until &&
    new Date(participant.messaging_restricted_until).getTime() > Date.now()
  ) {
    throw new Error('Votre messagerie est temporairement restreinte. Vous pouvez contester cette mesure depuis votre espace recours.')
  }

  const recipients = await sql.query(
    `SELECT user_id FROM conversation_participants WHERE conversation_id = $1 AND user_id != $2`,
    [conversationId, senderId]
  )

  const recipientIds = recipients.map((recipient: any) => recipient.user_id)
  const acceptedMatchRows = recipientIds.length > 0
    ? await sql.query(
        `SELECT 1 FROM user_matches
         WHERE status = 'accepted'
           AND (
             (user_id_1 = $1 AND user_id_2 = ANY($2::uuid[]))
             OR
             (user_id_2 = $1 AND user_id_1 = ANY($2::uuid[]))
           )
           AND NOT EXISTS (
             SELECT 1 FROM user_blocks
             WHERE (blocker_id = $1 AND blocked_id = ANY($2::uuid[]))
                OR (blocked_id = $1 AND blocker_id = ANY($2::uuid[]))
           )
         LIMIT 1`,
        [senderId, recipientIds]
      )
    : []

  const adminParticipantRows = acceptedMatchRows.length === 0
    ? await sql.query(
        `SELECT 1
         FROM conversation_participants cp
         JOIN users u ON u.id = cp.user_id
         WHERE cp.conversation_id = $1
           AND u.role = 'admin'
         LIMIT 1`,
        [conversationId]
      )
    : []

  if (acceptedMatchRows.length === 0 && adminParticipantRows.length === 0) {
    log('warn', 'Message blocked without accepted match', { conversationId, senderId })
    throw new Error('La messagerie nécessite un match accepté avant échange.')
  }

  if (messageContent) {
    try {
      await enforceMemberContent({
        actorUserId: senderId,
        surface: 'message',
        content: messageContent
      })
    } catch (error) {
      if (isContactSafetyError(error)) {
        return {
          delivery_status: 'blocked' as const,
          moderation_outcome: 'block' as const,
          reason: CONTACT_SAFETY_EXPLANATION
        }
      }
      throw error
    }
  }

  const moderation = await evaluateMessageModeration({
    senderId,
    content: messageContent
  })

  if (moderation.outcome === 'hold' || moderation.outcome === 'restrict') {
    const moderationCase = await createModerationCase({
      conversationId,
      senderId,
      content: messageContent,
      evaluation: moderation
    })
    if (moderation.outcome === 'restrict') {
      await sql.query(
        `UPDATE users
         SET messaging_restricted_until = NOW() + INTERVAL '24 hours', updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [senderId]
      )
    }
    return {
      delivery_status: 'held' as const,
      moderation_outcome: moderation.outcome,
      case_id: moderationCase.id,
      reason: 'Ce message attend un réexamen humain au titre de la charte de sécurité.'
    }
  }

  // Insert the new message
  const [newMessage] = await sql.query(
    `WITH message_state AS (
       SELECT
         COUNT(*)::int AS prior_message_count,
         COUNT(DISTINCT sender_id)::int AS prior_sender_count,
         BOOL_OR(sender_id = $2) AS sender_had_messages
       FROM messages
       WHERE conversation_id = $1
     ), inserted_message AS (
       INSERT INTO messages (conversation_id, sender_id, content, is_read)
       VALUES ($1, $2, $3, false)
       RETURNING *
     )
     SELECT inserted_message.*, message_state.prior_message_count,
       message_state.prior_sender_count, COALESCE(message_state.sender_had_messages, false) AS sender_had_messages
     FROM inserted_message CROSS JOIN message_state;`,
    [conversationId, senderId, messageContent]
  )

  const savedAttachments = []
  for (const [index, attachment] of messageAttachments.entries()) {
    const [savedAttachment] = await sql.query(
      `INSERT INTO message_attachments
        (message_id, url, media_type, file_name, mime_type, size_bytes, duration_seconds, width, height, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *;`,
      [
        newMessage.id,
        attachment.url,
        attachment.mediaType,
        attachment.fileName || null,
        attachment.mimeType,
        attachment.sizeBytes,
        attachment.durationSeconds || null,
        attachment.width || null,
        attachment.height || null,
        index
      ]
    )
    savedAttachments.push(savedAttachment)
  }

  // Update the conversation's updated_at timestamp
  await sql.query(`UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = $1;`, [conversationId])

  const activationEvents: ProductEventInput[] = [{
    eventName: 'message_sent' as const,
    userId: senderId,
    metadata: {
      surface: 'conversation',
      media_type: messageAttachments[0]?.mediaType || 'text'
    }
  }]
  if (Number(newMessage.prior_message_count || 0) === 0) {
    activationEvents.push({
      eventName: 'conversation_started',
      userId: senderId,
      metadata: { surface: 'conversation', media_type: messageAttachments[0]?.mediaType || 'text' }
    })
  }
  if (Number(newMessage.prior_message_count || 0) > 0 && !newMessage.sender_had_messages) {
    activationEvents.push({
      eventName: 'message_replied',
      userId: senderId,
      metadata: { surface: 'conversation', media_type: messageAttachments[0]?.mediaType || 'text' }
    })
  }
  await trackProductEvents(activationEvents)

  let moderationCaseId: string | null = null
  if (moderation.shouldCreateCase) {
    const moderationCase = await createModerationCase({
      conversationId,
      senderId,
      content: messageContent,
      sourceId: newMessage.id,
      evaluation: moderation
    })
    moderationCaseId = moderationCase.id
  }

  // Notify all recipients except the sender. A voice message stays unread in the
  // bell until it is played: seeing the bubble is not hearing it.
  const isVoice = messageAttachments.some(attachment => attachment.mediaType === 'audio')
  for (const recipient of recipients) {
    await createNotification({
      userId: recipient.user_id,
      type: 'new_message',
      title: isVoice ? 'Nouveau message vocal' : 'Nouveau message',
      description: isVoice ? 'Vous avez reçu un message vocal.' : 'Vous avez reçu un nouveau message.',
      link: `/messages/${conversationId}`,
      ...(isVoice ? { metadata: { voice_message_id: newMessage.id } } : {}),
    })
    await sendMemberActivityEmail({
      recipientId: recipient.user_id,
      purpose: 'message_alert',
      notificationKey: `message:${newMessage.id}`,
      subject: 'Nouvelle notification sur votre compte',
      text: 'Vous avez reçu un nouveau message. Connectez-vous pour le lire.',
      path: `/messages/${conversationId}`
    })
  }

  return {
    ...newMessage,
    attachments: savedAttachments,
    // This confirms persistence/server acceptance only. Recipient delivery is
    // recorded later by acknowledgeConversationMessageDelivery.
    delivery_status: 'sent' as const,
    delivered_at: null,
    moderation_outcome: moderation.outcome,
    case_id: moderationCaseId
  };
}
