import { beforeEach, describe, expect, it, vi } from 'vitest'

const queries: Array<{ text: string; params: unknown[] }> = []
let rows: unknown[][] = []
vi.mock('@/lib/db', () => ({
  sql: { query: vi.fn(async (text: string, params: unknown[] = []) => { queries.push({ text, params }); return rows.shift() ?? [] }) }
}))

import { extractToken, tokensMatch, authenticateMcpRequest, McpAuthError } from '@/lib/mcp/auth'
import { handleRpc, handlePayload } from '@/lib/mcp/server'
import { listTools, callTool } from '@/lib/mcp/tools'
import { isPublicPath } from '@/lib/route-access'

const agent = { id: '11111111-1111-4111-8111-111111111111', admin: true }
const other = '22222222-2222-4222-8222-222222222222'
const TOKEN = 'a'.repeat(40)

beforeEach(() => { queries.length = 0; rows = []; vi.unstubAllEnvs() })

describe('authentification MCP', () => {
  it('lit le jeton en Bearer, en en-tête dédié ou en ?key=', () => {
    expect(extractToken(new Request('https://x.test/api/mcp', { headers: { authorization: 'Bearer abc' } }))).toBe('abc')
    expect(extractToken(new Request('https://x.test/api/mcp', { headers: { 'x-mcp-token': 'def' } }))).toBe('def')
    expect(extractToken(new Request('https://x.test/api/mcp?key=ghi'))).toBe('ghi')
    expect(extractToken(new Request('https://x.test/api/mcp'))).toBeNull()
  })
  it('compare les jetons sans accepter les valeurs fausses ou vides', () => {
    expect(tokensMatch(TOKEN, TOKEN)).toBe(true)
    expect(tokensMatch('b'.repeat(40), TOKEN)).toBe(false)
    expect(tokensMatch(null, TOKEN)).toBe(false)
  })
  it('reste éteint (503) sans configuration', async () => {
    await expect(authenticateMcpRequest(new Request('https://x.test/api/mcp'))).rejects.toMatchObject({ status: 503 })
  })
  it('refuse (401) un mauvais jeton et accepte le bon avec un compte admin', async () => {
    vi.stubEnv('MCP_AGENT_TOKEN', TOKEN); vi.stubEnv('MCP_AGENT_USER_ID', agent.id)
    await expect(authenticateMcpRequest(new Request('https://x.test/api/mcp', { headers: { authorization: 'Bearer nope' } }))).rejects.toBeInstanceOf(McpAuthError)
    rows = [[{ id: agent.id, role: 'admin' }]]
    await expect(authenticateMcpRequest(new Request('https://x.test/api/mcp', { headers: { authorization: `Bearer ${TOKEN}` } }))).resolves.toEqual(agent)
  })
  it('refuse un jeton trop court même s’il correspond', async () => {
    vi.stubEnv('MCP_AGENT_TOKEN', 'court'); vi.stubEnv('MCP_AGENT_USER_ID', agent.id)
    await expect(authenticateMcpRequest(new Request('https://x.test/api/mcp', { headers: { authorization: 'Bearer court' } }))).rejects.toMatchObject({ status: 503 })
  })
  it('/api/mcp échappe à l’authentification par session', () => { expect(isPublicPath('/api/mcp')).toBe(true) })
})

describe('protocole MCP', () => {
  it('initialize négocie la version et annonce les outils', async () => {
    const res: any = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }, agent)
    expect(res.result.protocolVersion).toBe('2025-03-26')
    expect(res.result.capabilities.tools).toBeDefined()
  })
  it('tools/list expose les outils avec un schéma, lecture seule marquée', async () => {
    const res: any = await handleRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, agent)
    const names = res.result.tools.map((t: any) => t.name)
    expect(names).toEqual(expect.arrayContaining(['platform_overview', 'moderation_queue_list', 'moderation_decide', 'member_message_send']))
    expect(res.result.tools.find((t: any) => t.name === 'platform_overview').annotations.readOnlyHint).toBe(true)
    expect(res.result.tools.find((t: any) => t.name === 'member_set_status').annotations.readOnlyHint).toBe(false)
  })
  it('les notifications ne reçoivent pas de réponse, les méthodes inconnues une erreur', async () => {
    expect(await handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, agent)).toBeNull()
    const res: any = await handleRpc({ jsonrpc: '2.0', id: 3, method: 'nope' }, agent)
    expect(res.error.code).toBe(-32601)
  })
  it('gère les lots et rejette le JSON-RPC invalide', async () => {
    const batch: any = await handlePayload([{ jsonrpc: '2.0', id: 1, method: 'ping' }, { jsonrpc: '2.0', method: 'notifications/initialized' }], agent)
    expect(batch).toHaveLength(1)
    const bad: any = await handlePayload({ hello: 'world' }, agent)
    expect(bad.error.code).toBe(-32600)
  })
})

describe('outils', () => {
  it('chaque outil d’écriture exige un motif', () => {
    for (const tool of listTools(agent).filter(t => !t.annotations.readOnlyHint)) {
      expect((tool.inputSchema as any).required).toContain('reason')
    }
  })
  it('refuse des arguments invalides sans toucher à la base', async () => {
    const res = await callTool('moderation_decide', { case_id: 'pas-un-uuid', action: 'permanent_ban', reason: 'x' }, agent)
    expect(res.isError).toBe(true)
    expect(queries).toHaveLength(0)
  })
  it('refuse un motif trop court pour une écriture', async () => {
    const res = await callTool('member_set_status', { user_id: other, action: 'ban', reason: 'court' }, agent)
    expect(res.isError).toBe(true)
    expect(queries).toHaveLength(0)
  })
  it('protège les administrateurs, modérateurs et le compte de l’agent', async () => {
    rows = [[{ id: other, role: 'admin', name: 'A', status: 'active', is_banned: false }]]
    const admin = await callTool('member_set_status', { user_id: other, action: 'ban', reason: 'motif suffisant' }, agent)
    expect(admin.isError).toBe(true)
    expect(admin.content[0]!.text).toMatch(/protégés/)
    const self = await callTool('member_set_status', { user_id: agent.id, action: 'ban', reason: 'motif suffisant' }, agent)
    expect(self.content[0]!.text).toMatch(/propre compte/)
    expect(queries.some(q => /UPDATE users/.test(q.text))).toBe(false)
  })
  it('un bannissement met à jour le membre et écrit au journal d’audit', async () => {
    rows = [[{ id: other, role: 'user', name: 'M', status: 'active', is_banned: false }], [], []]
    const res = await callTool('member_set_status', { user_id: other, action: 'ban', reason: 'harcèlement répété documenté' }, agent)
    expect(res.isError).toBeUndefined()
    expect(queries.some(q => /SET is_banned = TRUE/.test(q.text))).toBe(true)
    const log = queries.find(q => /INSERT INTO admin_audit_log/.test(q.text))!
    expect(log.params[0]).toBe(agent.id)
    expect(String(log.params[1])).toBe('mcp_member_set_status')
  })
  it('une décision de modération indique qu’elle est automatisée et ouvre le recours', async () => {
    rows = [[{ id: other, user_id: null, status: 'new' }], [{ id: 'd1' }], [], []]
    const res = await callTool('moderation_decide', { case_id: other, action: 'warning', reason: 'propos déplacés envers un membre' }, agent)
    expect(res.isError).toBeUndefined()
    const insert = queries.find(q => /INSERT INTO moderation_decisions/.test(q.text))!
    expect(String(insert.params[4])).toMatch(/agent automatisé/)
    expect(String(insert.params[4])).toMatch(/contester/)
  })
})
