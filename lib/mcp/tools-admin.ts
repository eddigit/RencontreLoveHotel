import { z } from 'zod'
import { sql } from '@/lib/db'
import {
  audit, idProp, int, obj, optional, reason, reasonProp, sendAgentMessage, str, uuid,
  type ToolDefinition
} from '@/lib/mcp/tool-kit'

export const adminTools: ToolDefinition[] = [
  {
    name: 'member_note_add',
    description: 'Ajoute une note interne sur un membre (jamais visible du membre). Les notes sont relues par member_notes_list et rangées dans le journal d’audit.',
    inputSchema: obj({ user_id: idProp('du membre'), reason: str('Texte de la note (8 à 2000 caractères)') }, ['user_id', 'reason']),
    writes: true,
    schema: z.object({ user_id: uuid, reason }).strict(),
    run: async ({ user_id, reason: note }, agent) => {
      const [member] = await sql.query('SELECT id FROM users WHERE id = $1', [user_id])
      if (!member) throw new Error('Membre introuvable.')
      await audit(agent, 'member_note', 'user', user_id, note, { kind: 'internal_note' })
      return { success: true }
    }
  },
  {
    name: 'member_notes_list',
    description: 'Notes internes et historique des actions de l’équipe (humains et agent) sur un membre, les plus récentes d’abord.',
    inputSchema: obj({ user_id: idProp('du membre'), limit: int('Nombre (défaut 30)', 1, 200) }, ['user_id']),
    writes: false,
    schema: z.object({ user_id: uuid, limit: z.number().int().min(1).max(200).default(30) }).strict(),
    run: async ({ user_id, limit: max }) => sql.query(
      `SELECT l.created_at, a.name AS author, l.action, l.reason AS text, l.metadata->>'via' AS via
       FROM admin_audit_log l LEFT JOIN users a ON a.id = l.admin_id
       WHERE l.target_id = $1 ORDER BY l.created_at DESC LIMIT $2`, [user_id, max]
    )
  },
  {
    name: 'feedback_reply',
    description: 'Répond à un retour (bug ou suggestion) par message privé au membre qui l’a envoyé, depuis le compte de l’équipe, puis met le retour à jour (in_progress par défaut, ou resolved). Pas d’e-mail.',
    inputSchema: obj({
      feedback_id: idProp('du retour'),
      content: str('Réponse (2000 caractères max)', { maxLength: 2000 }),
      status: str('Statut après réponse (défaut in_progress)', { enum: ['in_progress', 'resolved'] }),
      reason: reasonProp
    }, ['feedback_id', 'content', 'reason']),
    writes: true,
    schema: z.object({ feedback_id: uuid, content: z.string().trim().min(2).max(2000), status: z.enum(['in_progress', 'resolved']).default('in_progress'), reason }).strict(),
    run: async ({ feedback_id, content, status, reason: why }, agent) => {
      const [feedback] = await sql.query<Array<{ reporter_id: string | null }>>('SELECT reporter_id FROM community_feedback WHERE id = $1', [feedback_id])
      if (!feedback) throw new Error('Retour introuvable.')
      if (!feedback.reporter_id) throw new Error('Retour sans compte membre : impossible de répondre dans l’application.')
      const { conversationId, messageId } = await sendAgentMessage(agent, feedback.reporter_id, content)
      await sql.query(
        `UPDATE community_feedback SET status = $2, conversation_id = COALESCE(conversation_id, $3),
           resolved_by = CASE WHEN $2 = 'resolved' THEN COALESCE(resolved_by, $4::uuid) ELSE NULL END,
           resolved_at = CASE WHEN $2 = 'resolved' THEN COALESCE(resolved_at, CURRENT_TIMESTAMP) ELSE NULL END,
           updated_at = CURRENT_TIMESTAMP WHERE id = $1`, [feedback_id, status, conversationId, agent.id]
      )
      await audit(agent, 'feedback_reply', 'community_feedback', feedback_id, why, { status, conversation_id: conversationId, message_id: messageId })
      return { success: true, conversation_id: conversationId, status }
    }
  },
  {
    name: 'feedback_set_status_batch',
    description: 'Change le statut de plusieurs retours en une fois, avec un même motif journalisé pour chacun.',
    inputSchema: obj({ feedback_ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 50, description: 'Identifiants des retours (50 au plus)' }, status: str('Statut', { enum: ['open', 'in_progress', 'resolved'] }), reason: reasonProp }, ['feedback_ids', 'status', 'reason']),
    writes: true,
    schema: z.object({ feedback_ids: z.array(uuid).min(1).max(50), status: z.enum(['open', 'in_progress', 'resolved']), reason }).strict(),
    run: async ({ feedback_ids, status, reason: why }, agent) => {
      const rows = await sql.query<Array<{ id: string }>>(
        `UPDATE community_feedback SET status = $2,
           resolved_by = CASE WHEN $2 <> 'resolved' THEN NULL WHEN status = 'resolved' THEN resolved_by ELSE $3::uuid END,
           resolved_at = CASE WHEN $2 = 'resolved' THEN COALESCE(resolved_at, CURRENT_TIMESTAMP) ELSE NULL END,
           updated_at = CURRENT_TIMESTAMP WHERE id = ANY($1::uuid[]) RETURNING id`, [Array.from(new Set(feedback_ids)), status, agent.id]
      )
      for (const row of rows) await audit(agent, 'feedback_set_status', 'community_feedback', row.id, why, { status, batch: true })
      return { success: true, updated: rows.length, not_found: feedback_ids.length - rows.length }
    }
  },
  {
    name: 'conciergerie_list',
    description: 'Demandes de conciergerie (soirées sur mesure, chambres, rideaux ouverts), les plus récentes d’abord. Coordonnées masquées : seul compte la présence d’un compte membre.',
    inputSchema: obj({ limit: int('Nombre (défaut 20)', 1, 100) }),
    writes: false,
    schema: z.object({ limit: z.number().int().min(1).max(100).default(20) }).strict(),
    run: async ({ limit: max }) => sql.query(
      `SELECT c.id, c.created_at, c.request_type, c.nom AS name, c.user_id, u.name AS member_name, c.besoin AS request,
              c.budget, c.venue_preference, c.desired_date, c.party_size, c.mood, c.response_preference,
              c.email_sent, c.conversation_id, (c.user_id IS NOT NULL) AS can_reply_in_app
       FROM conciergerie_requests c LEFT JOIN users u ON u.id = c.user_id
       ORDER BY c.created_at DESC LIMIT $1`, [max]
    )
  },
  {
    name: 'conciergerie_reply',
    description: 'Répond à une demande de conciergerie par message privé dans l’application (seulement si la demande vient d’un membre connecté). Pas d’e-mail.',
    inputSchema: obj({ request_id: idProp('de la demande'), content: str('Réponse (2000 caractères max)', { maxLength: 2000 }), reason: reasonProp }, ['request_id', 'content', 'reason']),
    writes: true,
    schema: z.object({ request_id: uuid, content: z.string().trim().min(2).max(2000), reason }).strict(),
    run: async ({ request_id, content, reason: why }, agent) => {
      const [request] = await sql.query<Array<{ user_id: string | null }>>('SELECT user_id FROM conciergerie_requests WHERE id = $1', [request_id])
      if (!request) throw new Error('Demande introuvable.')
      if (!request.user_id) throw new Error('Demande d’un visiteur sans compte : réponse par e-mail réservée à un humain.')
      const { conversationId } = await sendAgentMessage(agent, request.user_id, content)
      await sql.query('UPDATE conciergerie_requests SET conversation_id = COALESCE(conversation_id, $2), updated_at = CURRENT_TIMESTAMP WHERE id = $1', [request_id, conversationId])
      await audit(agent, 'conciergerie_reply', 'conciergerie_request', request_id, why, { conversation_id: conversationId })
      return { success: true, conversation_id: conversationId }
    }
  },
  {
    name: 'audit_log_list',
    description: 'Journal d’audit des actions d’administration : celles de l’agent (défaut) ou de toute l’équipe.',
    inputSchema: obj({ scope: str('agent (défaut) ou all', { enum: ['agent', 'all'] }), action: str('Filtre sur le nom d’action (ex. mcp_member_set_status)'), limit: int('Nombre (défaut 50)', 1, 200) }),
    writes: false,
    schema: z.object({ scope: z.enum(['agent', 'all']).default('agent'), action: z.string().trim().max(80).optional(), limit: z.number().int().min(1).max(200).default(50) }).strict(),
    run: async ({ scope, action, limit: max }, agent) => sql.query(
      `SELECT l.created_at, a.name AS actor, l.action, l.target_type, l.target_id, l.reason, l.metadata
       FROM admin_audit_log l LEFT JOIN users a ON a.id = l.admin_id
       WHERE ($1 = 'all' OR l.admin_id = $2) AND ($3::text IS NULL OR l.action = $3)
       ORDER BY l.created_at DESC LIMIT $4`, [scope, agent.id, action ?? null, max]
    )
  },
  {
    name: 'technical_health',
    description: 'Santé technique sur N jours : e-mails envoyés ou en échec par usage, dernières erreurs d’envoi, e-mails d’activité aux membres, abonnements aux notifications du téléphone.',
    inputSchema: obj({ days: int('Fenêtre en jours (défaut 7)', 1, 90) }),
    writes: false,
    schema: z.object({ days: z.number().int().min(1).max(90).default(7) }).strict(),
    run: async ({ days }) => {
      const emails = await sql.query(
        `SELECT purpose, status, COUNT(*)::int AS count FROM email_send_logs
         WHERE created_at >= NOW() - ($1::int * INTERVAL '1 day') GROUP BY 1, 2 ORDER BY 1, 2`, [days]
      )
      const recentErrors = await sql.query(
        `SELECT created_at, purpose, LEFT(error_message, 200) AS error FROM email_send_logs
         WHERE status <> 'sent' AND created_at >= NOW() - ($1::int * INTERVAL '1 day') ORDER BY created_at DESC LIMIT 10`, [days]
      )
      const activityEmails = await optional(() => sql.query(
        `SELECT purpose, status, COUNT(*)::int AS count FROM member_activity_email_deliveries
         WHERE created_at >= NOW() - ($1::int * INTERVAL '1 day') GROUP BY 1, 2 ORDER BY 1, 2`, [days]
      ), [])
      const [push] = await optional(() => sql.query(`SELECT COUNT(*)::int AS subscriptions, COUNT(DISTINCT user_id)::int AS members FROM push_subscriptions`), [null])
      return { window_days: days, emails, recent_email_errors: recentErrors, member_activity_emails: activityEmails, push_notifications: push }
    }
  }
]
