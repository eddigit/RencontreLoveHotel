import { z } from 'zod'
import { sql } from '@/lib/db'
import type { McpAgent } from '@/lib/mcp/auth'

export type ToolDefinition = {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  /** Les outils d'écriture exigent un motif et sont journalisés. */
  writes: boolean
  schema: z.ZodTypeAny
  run: (input: any, agent: McpAgent) => Promise<unknown>
}

export const uuid = z.string().uuid()
export const reason = z.string().trim().min(8, 'Motif détaillé requis (8 caractères minimum)').max(2000)
export const limit = (max: number, fallback: number) => z.number().int().min(1).max(max).default(fallback)

export const str = (description: string, extra: Record<string, unknown> = {}) => ({ type: 'string', description, ...extra })
export const int = (description: string, minimum: number, maximum: number) => ({ type: 'integer', description, minimum, maximum })
export const bool = (description: string) => ({ type: 'boolean', description })
export const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object', properties, required, additionalProperties: false
})
export const idProp = (what: string) => str(`Identifiant (UUID) ${what}`)
export const idsProp = (what: string, max: number) => ({ type: 'array', items: { type: 'string' }, minItems: 1, maxItems: max, description: `Identifiants (UUID) ${what}, ${max} au plus` })
export const reasonProp = str('Motif détaillé (8 caractères minimum), conservé dans le journal d’audit')

export async function audit(agent: McpAgent, tool: string, targetType: string, targetId: string | null, why: string, metadata: Record<string, unknown> = {}) {
  await sql.query(
    `INSERT INTO admin_audit_log (admin_id, action, target_type, target_id, reason, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [agent.id, `mcp_${tool}`, targetType, targetId, why, JSON.stringify({ via: 'mcp_agent', ...metadata })]
  )
}

export async function protectedMember(userId: string, agent: McpAgent) {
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

/** Un blocage, dans un sens ou dans l'autre, interdit tout message de l'agent, quel que soit son rôle. */
export async function refuseIfBlocked(agent: McpAgent, memberIds: string[]) {
  const [blocked] = await sql.query<Array<{ ok: number }>>(
    `SELECT 1 AS ok FROM user_blocks
     WHERE (blocker_id = $1 AND blocked_id = ANY($2::uuid[])) OR (blocked_id = $1 AND blocker_id = ANY($2::uuid[])) LIMIT 1`,
    [agent.id, memberIds]
  )
  if (blocked) throw new Error('Blocage entre ce membre et le compte de l’agent : message impossible.')
}

/** Message privé de l'agent (équipe Joug) vers un membre, dans leur conversation à deux. */
export async function sendAgentMessage(agent: McpAgent, userId: string, content: string) {
  const [recipient] = await sql.query<Array<{ id: string; is_banned: boolean | null }>>('SELECT id, is_banned FROM users WHERE id = $1', [userId])
  if (!recipient) throw new Error('Destinataire introuvable.')
  if (recipient.is_banned) throw new Error('Destinataire banni : message non envoyé.')
  if (userId === agent.id) throw new Error('L’agent ne peut pas s’écrire à lui-même.')
  await refuseIfBlocked(agent, [userId])
  const [existing] = await sql.query<Array<{ id: string }>>(
    `SELECT c.id FROM conversations c
     JOIN conversation_participants a ON a.conversation_id = c.id AND a.user_id = $1
     JOIN conversation_participants b ON b.conversation_id = c.id AND b.user_id = $2
     WHERE NOT EXISTS (SELECT 1 FROM conversation_participants o WHERE o.conversation_id = c.id AND o.user_id NOT IN ($1, $2))
     LIMIT 1`, [agent.id, userId]
  )
  let conversationId = existing?.id
  if (!conversationId) {
    const [created] = await sql.query<Array<{ id: string }>>('INSERT INTO conversations DEFAULT VALUES RETURNING id')
    conversationId = created!.id
    await sql.query('INSERT INTO conversation_participants (conversation_id, user_id) VALUES ($1, $2), ($1, $3)', [conversationId, agent.id, userId])
  }
  const [message] = await sql.query<Array<{ id: string }>>(
    'INSERT INTO messages (conversation_id, sender_id, content, is_read) VALUES ($1, $2, $3, FALSE) RETURNING id',
    [conversationId, agent.id, content]
  )
  await sql.query('UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = $1', [conversationId])
  return { conversationId, messageId: message?.id }
}

/** Requête tolérante : renvoie `fallback` si une table optionnelle manque. */
export async function optional<T>(run: () => Promise<T>, fallback: T): Promise<T> {
  try { return await run() } catch { return fallback }
}
