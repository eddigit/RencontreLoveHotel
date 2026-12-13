import { createHash, timingSafeEqual } from 'node:crypto'
import { sql } from '@/lib/db'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type McpAgent = { id: string }

export class McpAuthError extends Error {
  constructor(message: string, readonly status: 401 | 503) {
    super(message)
  }
}

function digest(value: string) {
  return createHash('sha256').update(value).digest()
}

export function extractToken(request: Request): string | null {
  const header = request.headers.get('authorization') || ''
  const bearer = /^Bearer\s+(.+)$/i.exec(header)?.[1]?.trim()
  if (bearer) return bearer
  const custom = request.headers.get('x-mcp-token')?.trim()
  if (custom) return custom
  // Connecteurs qui n'acceptent qu'une URL : ?key=...
  return new URL(request.url).searchParams.get('key')
}

export function tokensMatch(provided: string | null, expected: string): boolean {
  if (!provided) return false
  return timingSafeEqual(digest(provided), digest(expected))
}

/**
 * Le serveur reste éteint tant que MCP_AGENT_TOKEN (≥ 32 caractères) et
 * MCP_AGENT_USER_ID (compte administrateur dédié à l'agent) ne sont pas définis.
 */
export async function authenticateMcpRequest(request: Request): Promise<McpAgent> {
  const expected = process.env.MCP_AGENT_TOKEN || ''
  const agentId = process.env.MCP_AGENT_USER_ID || ''
  if (expected.length < 32 || !UUID.test(agentId)) {
    throw new McpAuthError('Serveur MCP non configuré', 503)
  }
  if (!tokensMatch(extractToken(request), expected)) {
    throw new McpAuthError('Jeton invalide', 401)
  }
  const [agent] = await sql.query<Array<{ id: string }>>(
    `SELECT id FROM users
     WHERE id = $1 AND role = 'admin' AND COALESCE(is_banned, FALSE) = FALSE`,
    [agentId]
  )
  if (!agent) throw new McpAuthError('Compte agent introuvable ou non administrateur', 503)
  return { id: agent.id }
}
