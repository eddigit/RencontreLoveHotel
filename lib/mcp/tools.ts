import { z } from 'zod'
import { sql } from '@/lib/db'
import type { McpAgent } from '@/lib/mcp/auth'

export type McpToolResult = { content: Array<{ type: 'text'; text: string }>; isError?: boolean }

type ToolDefinition = {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  /** Les outils d'écriture exigent un motif et sont journalisés. */
  writes: boolean
  schema: z.ZodTypeAny
  run: (input: any, agent: McpAgent) => Promise<unknown>
}

const uuid = z.string().uuid()
const reason = z.string().trim().min(8, 'Motif détaillé requis (8 caractères minimum)').max(2000)
const limit = (max: number, fallback: number) => z.number().int().min(1).max(max).default(fallback)

const str = (description: string, extra: Record<string, unknown> = {}) => ({ type: 'string', description, ...extra })
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object', properties, required, additionalProperties: false
})
const idProp = (what: string) => str(`Identifiant (UUID) ${what}`)
const reasonProp = str('Motif détaillé (8 caractères minimum), conservé dans le journal d’audit')

async function audit(agent: McpAgent, tool: string, targetType: string, targetId: string, why: string, metadata: Record<string, unknown> = {}) {
  await sql.query(
    `INSERT INTO admin_audit_log (admin_id, action, target_type, target_id, reason, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [agent.id, `mcp_${tool}`, targetType, targetId, why, JSON.stringify({ via: 'mcp_agent', ...metadata })]
  )
}

async function protectedMember(userId: string, agent: McpAgent) {
  if (userId === agent.id) throw new Error('L’agent ne peut pas agir sur son propre compte.')
  const [member] = await sql.query<Array<{ id: string; role: string | null; name: string | null; status: string | null; is_banned: boolean | null }>>(
    'SELECT id, role, name, status, is_banned FROM users WHERE id = $1', [userId]
  )
  if (!member) throw new Error('Membre introuvable.')
  if (member.role === 'admin' || member.role === 'community_moderator') {
    throw new Error('Les comptes administrateurs et modérateurs sont protégés : action réservée à un humain.')
  }
  return member
}

const tools: ToolDefinition[] = [
  {
    name: 'platform_overview',
    description: 'Vue d’ensemble : membres, inscriptions du jour, dossiers de modération en attente, retours ouverts, vérifications photo en attente.',
    inputSchema: obj({}),
    writes: false,
    schema: z.object({}).strict(),
    run: async () => {
      const [row] = await sql.query<Array<Record<string, string>>>(
        `SELECT
           (SELECT COUNT(*) FROM users WHERE COALESCE(is_banned, FALSE) = FALSE)::text AS members,
           (SELECT COUNT(*) FROM users WHERE created_at >= NOW() - INTERVAL '24 hours')::text AS registrations_24h,
           (SELECT COUNT(*) FROM users WHERE created_at >= NOW() - INTERVAL '24 hours' AND COALESCE(onboarding_completed, FALSE) = FALSE)::text AS unfinished_registrations_24h,
           (SELECT COUNT(*) FROM users WHERE COALESCE(is_banned, FALSE) OR status = 'banned')::text AS banned,
           (SELECT COUNT(*) FROM moderation_queue WHERE status IN ('new','in_review','escalated'))::text AS moderation_pending,
           (SELECT COUNT(*) FROM moderation_queue WHERE status IN ('new','in_review','escalated') AND severity IN ('high','critical'))::text AS moderation_high,
           (SELECT COUNT(*) FROM community_feedback WHERE status IN ('open','in_progress'))::text AS feedback_open,
           (SELECT COUNT(*) FROM messages WHERE created_at >= CURRENT_DATE)::text AS messages_today`
      )
      let photoPending = '0'
      try {
        const [p] = await sql.query<Array<{ n: string }>>(`SELECT COUNT(*)::text AS n FROM private_photo_verification_requests WHERE status = 'pending'`)
        photoPending = p?.n || '0'
      } catch { /* table absente : aucune vérification */ }
      return { ...row, photo_verifications_pending: photoPending }
    }
  },
  {
    name: 'registrations_recent',
    description: 'Derniers inscrits (sans e-mail), pour repérer les comptes bloqués à l’inscription ou suspects.',
    inputSchema: obj({ hours: { type: 'integer', minimum: 1, maximum: 720, description: 'Fenêtre en heures (défaut 24)' }, limit: { type: 'integer', minimum: 1, maximum: 100 } }),
    writes: false,
    schema: z.object({ hours: z.number().int().min(1).max(720).default(24), limit: limit(100, 30) }).strict(),
    run: async ({ hours, limit: max }) => sql.query(
      `SELECT id, name, created_at, email_verified, onboarding_completed, status, COALESCE(is_banned, FALSE) AS is_banned
       FROM users WHERE created_at >= NOW() - ($1::int * INTERVAL '1 hour')
       ORDER BY created_at DESC LIMIT $2`, [hours, max]
    )
  },
  {
    name: 'member_get',
    description: 'Fiche de modération d’un membre : statut, restrictions, nombre de dossiers et décisions passées. L’e-mail n’est pas exposé.',
    inputSchema: obj({ user_id: idProp('du membre') }, ['user_id']),
    writes: false,
    schema: z.object({ user_id: uuid }).strict(),
    run: async ({ user_id }) => {
      const [member] = await sql.query(
        `SELECT id, name, role, status, COALESCE(is_banned, FALSE) AS is_banned, email_verified, onboarding_completed,
                messaging_restricted_until, created_at, updated_at
         FROM users WHERE id = $1`, [user_id]
      )
      if (!member) throw new Error('Membre introuvable.')
      const cases = await sql.query(
        `SELECT id, severity, status, reason, created_at FROM moderation_queue WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20`, [user_id]
      )
      const decisions = await sql.query(
        `SELECT d.action, d.reason, d.created_at FROM moderation_decisions d
         JOIN moderation_queue q ON q.id = d.case_id WHERE q.user_id = $1 ORDER BY d.created_at DESC LIMIT 20`, [user_id]
      )
      return { member, moderation_cases: cases, past_decisions: decisions }
    }
  },
  {
    name: 'moderation_queue_list',
    description: 'File de modération (signalements et détections), les plus graves puis les plus récents d’abord.',
    inputSchema: obj({
      status: str('Filtre de statut', { enum: ['new', 'in_review', 'escalated', 'ignored', 'actioned'] }),
      severity: str('Filtre de gravité', { enum: ['low', 'medium', 'high', 'critical'] }),
      limit: { type: 'integer', minimum: 1, maximum: 50 }
    }),
    writes: false,
    schema: z.object({
      status: z.enum(['new', 'in_review', 'escalated', 'ignored', 'actioned']).optional(),
      severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
      limit: limit(50, 20)
    }).strict(),
    run: async ({ status, severity, limit: max }) => sql.query(
      `SELECT q.id, q.source_type, q.user_id, COALESCE(NULLIF(u.name, ''), q.subject_pseudonym) AS subject_name,
              q.severity, q.status, q.reason, q.matched_keywords, q.excerpt, q.created_at
       FROM moderation_queue q LEFT JOIN users u ON u.id = q.user_id
       WHERE ($1::text IS NULL OR q.status = $1) AND ($2::text IS NULL OR q.severity = $2)
         AND ($1::text IS NOT NULL OR q.status IN ('new','in_review','escalated'))
       ORDER BY CASE q.severity WHEN 'critical' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END DESC, q.created_at DESC
       LIMIT $3`, [status ?? null, severity ?? null, max]
    )
  },
  {
    name: 'moderation_case_get',
    description: 'Détail d’un dossier de modération (extrait, motif, déclaration du signalant, décisions précédentes). La consultation est tracée.',
    inputSchema: obj({ case_id: idProp('du dossier') }, ['case_id']),
    writes: false,
    schema: z.object({ case_id: uuid }).strict(),
    run: async ({ case_id }, agent) => {
      const [item] = await sql.query(
        `SELECT q.id, q.source_type, q.user_id, COALESCE(NULLIF(u.name, ''), q.subject_pseudonym) AS subject_name,
                q.severity, q.status, q.reason, q.matched_keywords, q.excerpt,
                NULLIF(TRIM(q.metadata->'evidence'->>'description'), '') AS reporter_declaration, q.created_at
         FROM moderation_queue q LEFT JOIN users u ON u.id = q.user_id WHERE q.id = $1`, [case_id]
      )
      if (!item) throw new Error('Dossier introuvable.')
      await sql.query(
        `INSERT INTO moderation_case_access (case_id, actor_id, actor_role, purpose) VALUES ($1, $2, 'admin', 'agent_mcp_review')`,
        [case_id, agent.id]
      )
      const decisions = await sql.query(
        'SELECT action, reason, created_at FROM moderation_decisions WHERE case_id = $1 ORDER BY created_at DESC', [case_id]
      )
      return { case: item, decisions }
    }
  },
  {
    name: 'moderation_decide',
    description: 'Prend une décision sur un dossier : no_action, reminder, warning, message_restriction (24 h), suspension, permanent_ban ou legal_escalation. La décision est consignée comme prise par un agent automatisé (information obligatoire du membre et recours possible).',
    inputSchema: obj({
      case_id: idProp('du dossier'),
      action: str('Décision', { enum: ['no_action', 'reminder', 'warning', 'message_restriction', 'suspension', 'permanent_ban', 'legal_escalation'] }),
      reason: reasonProp
    }, ['case_id', 'action', 'reason']),
    writes: true,
    schema: z.object({
      case_id: uuid,
      action: z.enum(['no_action', 'reminder', 'warning', 'message_restriction', 'suspension', 'permanent_ban', 'legal_escalation']),
      reason
    }).strict(),
    run: async ({ case_id, action, reason: why }, agent) => {
      const [item] = await sql.query<Array<{ id: string; user_id: string | null; status: string }>>(
        'SELECT id, user_id, status FROM moderation_queue WHERE id = $1', [case_id]
      )
      if (!item) throw new Error('Dossier introuvable.')
      if (item.user_id && ['suspension', 'permanent_ban', 'message_restriction'].includes(action)) {
        await protectedMember(item.user_id, agent)
      }
      const statement = `${why} Cette décision a été prise par un agent automatisé de modération de la plateforme. Vous pouvez la contester depuis votre espace recours : elle sera alors réexaminée par une personne.`
      const [decision] = await sql.query<Array<{ id: string }>>(
        `INSERT INTO moderation_decisions (case_id, actor_id, action, reason, statement_of_reasons, automation_contributed)
         VALUES ($1, $2, $3, $4, $5, TRUE) RETURNING id`, [case_id, agent.id, action, why, statement]
      )
      await sql.query(
        `UPDATE moderation_queue SET status = $2, resolved_by = $3, resolved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
        [case_id, action === 'legal_escalation' ? 'escalated' : 'actioned', agent.id]
      )
      if (item.user_id) {
        if (action === 'permanent_ban') {
          await sql.query(`UPDATE users SET is_banned = TRUE, status = 'banned', updated_at = CURRENT_TIMESTAMP WHERE id = $1`, [item.user_id])
        } else if (action === 'suspension') {
          await sql.query(`UPDATE users SET status = 'suspended', updated_at = CURRENT_TIMESTAMP WHERE id = $1`, [item.user_id])
        } else if (action === 'message_restriction') {
          await sql.query(`UPDATE users SET messaging_restricted_until = NOW() + INTERVAL '24 hours', updated_at = CURRENT_TIMESTAMP WHERE id = $1`, [item.user_id])
        }
      }
      await audit(agent, 'moderation_decide', 'moderation_queue', case_id, why, { action, decision_id: decision?.id })
      return { success: true, decision_id: decision?.id, action }
    }
  },
  {
    name: 'moderation_queue_set_status',
    description: 'Change le statut d’un élément de la file sans sanction (par exemple ignored ou in_review).',
    inputSchema: obj({ item_id: idProp('de l’élément'), status: str('Nouveau statut', { enum: ['in_review', 'ignored', 'escalated'] }), reason: reasonProp }, ['item_id', 'status', 'reason']),
    writes: true,
    schema: z.object({ item_id: uuid, status: z.enum(['in_review', 'ignored', 'escalated']), reason }).strict(),
    run: async ({ item_id, status, reason: why }, agent) => {
      const rows = await sql.query<Array<{ id: string }>>(
        `UPDATE moderation_queue SET status = $2,
           resolved_by = CASE WHEN $2 IN ('ignored','escalated') THEN $3::uuid ELSE resolved_by END,
           resolved_at = CASE WHEN $2 IN ('ignored','escalated') THEN CURRENT_TIMESTAMP ELSE resolved_at END,
           updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING id`, [item_id, status, agent.id]
      )
      if (!rows[0]) throw new Error('Élément introuvable.')
      await audit(agent, 'moderation_queue_set_status', 'moderation_queue', item_id, why, { status })
      return { success: true }
    }
  },
  {
    name: 'member_set_status',
    description: 'Suspend, bannit ou réactive un compte membre (jamais un administrateur ou modérateur). Réactiver lève aussi la restriction de messagerie.',
    inputSchema: obj({ user_id: idProp('du membre'), action: str('Action', { enum: ['suspend', 'ban', 'reinstate'] }), reason: reasonProp }, ['user_id', 'action', 'reason']),
    writes: true,
    schema: z.object({ user_id: uuid, action: z.enum(['suspend', 'ban', 'reinstate']), reason }).strict(),
    run: async ({ user_id, action, reason: why }, agent) => {
      await protectedMember(user_id, agent)
      if (action === 'ban') {
        await sql.query(`UPDATE users SET is_banned = TRUE, status = 'banned', updated_at = CURRENT_TIMESTAMP WHERE id = $1`, [user_id])
      } else if (action === 'suspend') {
        await sql.query(`UPDATE users SET status = 'suspended', updated_at = CURRENT_TIMESTAMP WHERE id = $1`, [user_id])
      } else {
        await sql.query(`UPDATE users SET is_banned = FALSE, status = 'active', messaging_restricted_until = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = $1`, [user_id])
      }
      await audit(agent, 'member_set_status', 'user', user_id, why, { action })
      return { success: true, action }
    }
  },
  {
    name: 'member_message_send',
    description: 'Écrit à un membre depuis le compte de l’agent (équipe Joug). Crée la conversation si besoin. Message de 2000 caractères maximum, sans notification push.',
    inputSchema: obj({ user_id: idProp('du destinataire'), content: str('Texte du message', { maxLength: 2000 }), reason: reasonProp }, ['user_id', 'content', 'reason']),
    writes: true,
    schema: z.object({ user_id: uuid, content: z.string().trim().min(1).max(2000), reason }).strict(),
    run: async ({ user_id, content, reason: why }, agent) => {
      const [recipient] = await sql.query<Array<{ id: string; is_banned: boolean | null }>>('SELECT id, is_banned FROM users WHERE id = $1', [user_id])
      if (!recipient) throw new Error('Destinataire introuvable.')
      if (recipient.is_banned) throw new Error('Destinataire banni : message non envoyé.')
      const [existing] = await sql.query<Array<{ id: string }>>(
        `SELECT c.id FROM conversations c
         JOIN conversation_participants a ON a.conversation_id = c.id AND a.user_id = $1
         JOIN conversation_participants b ON b.conversation_id = c.id AND b.user_id = $2
         LIMIT 1`, [agent.id, user_id]
      )
      let conversationId = existing?.id
      if (!conversationId) {
        const [created] = await sql.query<Array<{ id: string }>>('INSERT INTO conversations DEFAULT VALUES RETURNING id')
        conversationId = created!.id
        await sql.query('INSERT INTO conversation_participants (conversation_id, user_id) VALUES ($1, $2), ($1, $3)', [conversationId, agent.id, user_id])
      }
      const [message] = await sql.query<Array<{ id: string }>>(
        'INSERT INTO messages (conversation_id, sender_id, content, is_read) VALUES ($1, $2, $3, FALSE) RETURNING id',
        [conversationId, agent.id, content]
      )
      await audit(agent, 'member_message_send', 'user', user_id, why, { conversation_id: conversationId, message_id: message?.id })
      return { success: true, conversation_id: conversationId, message_id: message?.id }
    }
  },
  {
    name: 'feedback_list',
    description: 'Retours des membres (bugs et suggestions), les plus récents d’abord.',
    inputSchema: obj({
      status: str('Statut', { enum: ['open', 'in_progress', 'resolved'] }),
      kind: str('Type', { enum: ['bug', 'suggestion'] }),
      limit: { type: 'integer', minimum: 1, maximum: 50 }
    }),
    writes: false,
    schema: z.object({ status: z.enum(['open', 'in_progress', 'resolved']).optional(), kind: z.enum(['bug', 'suggestion']).optional(), limit: limit(50, 20) }).strict(),
    run: async ({ status, kind, limit: max }) => sql.query(
      `SELECT id, reporter_id, reporter_name, kind, message, page, status, created_at FROM community_feedback
       WHERE ($1::text IS NULL OR status = $1) AND ($2::text IS NULL OR kind = $2)
       ORDER BY created_at DESC LIMIT $3`, [status ?? null, kind ?? null, max]
    )
  },
  {
    name: 'feedback_set_status',
    description: 'Fait avancer un retour : open, in_progress ou resolved.',
    inputSchema: obj({ feedback_id: idProp('du retour'), status: str('Statut', { enum: ['open', 'in_progress', 'resolved'] }), reason: reasonProp }, ['feedback_id', 'status', 'reason']),
    writes: true,
    schema: z.object({ feedback_id: uuid, status: z.enum(['open', 'in_progress', 'resolved']), reason }).strict(),
    run: async ({ feedback_id, status, reason: why }, agent) => {
      const rows = await sql.query<Array<{ id: string }>>(
        `UPDATE community_feedback SET status = $2,
           resolved_by = CASE WHEN $2 <> 'resolved' THEN NULL WHEN status = 'resolved' THEN resolved_by ELSE $3::uuid END,
           resolved_at = CASE WHEN $2 = 'resolved' THEN COALESCE(resolved_at, CURRENT_TIMESTAMP) ELSE NULL END,
           updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING id`, [feedback_id, status, agent.id]
      )
      if (!rows[0]) throw new Error('Retour introuvable.')
      await audit(agent, 'feedback_set_status', 'community_feedback', feedback_id, why, { status })
      return { success: true }
    }
  },
  {
    name: 'photo_verifications_list',
    description: 'Demandes de vérification photo (métadonnées uniquement : l’image de preuve n’est jamais exposée à l’agent).',
    inputSchema: obj({ status: str('Statut (défaut pending)', { enum: ['pending', 'approved', 'rejected', 'removed'] }), limit: { type: 'integer', minimum: 1, maximum: 50 } }),
    writes: false,
    schema: z.object({ status: z.enum(['pending', 'approved', 'rejected', 'removed']).default('pending'), limit: limit(50, 20) }).strict(),
    run: async ({ status, limit: max }) => sql.query(
      `SELECT id, user_id, identity_kind, pseudonym_snapshot, status, submitted_at, expires_at, decided_at, decision_note
       FROM private_photo_verification_requests WHERE status = $1 ORDER BY submitted_at ASC LIMIT $2`, [status, max]
    )
  },
  {
    name: 'photo_verification_decide',
    description: 'Approuve, refuse ou retire une vérification photo. Réservé aux cas où la décision peut se prendre sans voir l’image : en cas de doute, laisser la demande à un humain.',
    inputSchema: obj({ request_id: idProp('de la demande'), decision: str('Décision', { enum: ['approve', 'reject', 'remove'] }), note: str('Note de décision (1000 caractères max)', { maxLength: 1000 }), reason: reasonProp }, ['request_id', 'decision', 'reason']),
    writes: true,
    schema: z.object({ request_id: uuid, decision: z.enum(['approve', 'reject', 'remove']), note: z.string().trim().max(1000).optional(), reason }).strict(),
    run: async ({ request_id, decision, note, reason: why }, agent) => {
      const status = decision === 'approve' ? 'approved' : decision === 'reject' ? 'rejected' : 'removed'
      const rows = await sql.query<Array<{ id: string }>>(
        `UPDATE private_photo_verification_requests
         SET status = $2, evidence_image = NULL, evidence_mime_type = NULL, evidence_bytes = NULL,
             decided_at = CURRENT_TIMESTAMP, decided_by = $3, decision_note = $4,
             evidence_purged_at = COALESCE(evidence_purged_at, CURRENT_TIMESTAMP)
         WHERE id = $1 AND (status = 'pending' OR ($2 = 'removed' AND status = 'approved')) RETURNING id`,
        [request_id, status, agent.id, note || null]
      )
      if (!rows[0]) throw new Error('Demande introuvable ou déjà traitée.')
      await audit(agent, 'photo_verification_decide', 'photo_verification', request_id, why, { decision })
      return { success: true, status }
    }
  }
]

export function listTools() {
  return tools.map(({ name, description, inputSchema, writes }) => ({
    name,
    description,
    inputSchema,
    annotations: { readOnlyHint: !writes, destructiveHint: writes && /ban|decide|set_status|verification_decide/.test(name), openWorldHint: false }
  }))
}

export async function callTool(name: string, args: unknown, agent: McpAgent): Promise<McpToolResult> {
  const tool = tools.find(candidate => candidate.name === name)
  if (!tool) return { isError: true, content: [{ type: 'text', text: `Outil inconnu : ${name}` }] }
  const parsed = tool.schema.safeParse(args ?? {})
  if (!parsed.success) {
    const detail = parsed.error.issues.map(issue => `${issue.path.join('.') || 'arguments'} : ${issue.message}`).join(' ; ')
    return { isError: true, content: [{ type: 'text', text: `Arguments invalides — ${detail}` }] }
  }
  try {
    const data = await tool.run(parsed.data, agent)
    return { content: [{ type: 'text', text: JSON.stringify(data, null, 1) }] }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erreur inconnue'
    console.warn('[mcp] outil en échec', name, message)
    return { isError: true, content: [{ type: 'text', text: message }] }
  }
}
