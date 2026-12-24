import { beforeEach, describe, expect, it, vi } from 'vitest'

const queries: Array<{ text: string; params: unknown[] }> = []
let answer: (text: string, params: unknown[]) => unknown[] = () => []
vi.mock('@/lib/db', () => ({
  sql: { query: vi.fn(async (text: string, params: unknown[] = []) => { queries.push({ text, params }); return answer(text, params) }) }
}))
const deliver = vi.fn()
vi.mock('@/lib/member-message-service', () => ({ deliverMemberMessage: (input: unknown) => deliver(input) }))
const request = vi.fn(); const accept = vi.fn(); const refuse = vi.fn()
vi.mock('@/lib/match-request-service', () => ({
  storeMatchRequest: (...args: unknown[]) => request(...args), storeMatchAcceptance: (...args: unknown[]) => accept(...args), storeMatchRefusal: (...args: unknown[]) => refuse(...args)
}))

import { authenticateMcpRequest } from '@/lib/mcp/auth'
import { callTool, listTools } from '@/lib/mcp/tools'
import { handleRpc } from '@/lib/mcp/server'

const id = (n: number) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`
const agent = { id: id(1), admin: false }
const [member, conversation, match] = [id(2), id(3), id(4)]
const reason = 'réponse à une question courante'
const reply = { conversation_id: conversation, content: 'Bonjour', idempotency_key: 'reponse-0001', reason }
const names = ['inbox_list', 'conversation_get', 'message_reply', 'match_requests_list', 'match_request_decide', 'match_request_send', 'notifications_list', 'notification_mark_read']
const data = (result: any) => JSON.parse(result.content[0].text)
const audits = () => queries.filter(q => /INSERT INTO admin_audit_log/.test(q.text))

beforeEach(() => { queries.length = 0; answer = () => []; vi.unstubAllEnvs(); [deliver, request, accept, refuse].forEach(mock => mock.mockReset()) })

describe('agent account access', () => {
  it('opens only the account tools when the agent is not an administrator', async () => {
    expect(listTools(agent).map(tool => tool.name)).toEqual(names)
    expect(listTools({ ...agent, admin: true })).toHaveLength(44)
    const refused = await callTool('member_set_status', { user_id: member, action: 'ban', reason: 'motif suffisant' }, agent)
    expect(refused.isError).toBe(true)
    expect(refused.content[0]!.text).toMatch(/réservé/)
    expect(queries).toHaveLength(0)
  })

  it('follows the role stored in the database on every request', async () => {
    vi.stubEnv('MCP_AGENT_TOKEN', 'a'.repeat(40)); vi.stubEnv('MCP_AGENT_USER_ID', agent.id)
    const call = () => authenticateMcpRequest(new Request('https://x.test/api/mcp', { headers: { authorization: `Bearer ${'a'.repeat(40)}` } }))
    answer = () => [{ id: agent.id, role: 'user' }]
    await expect(call()).resolves.toEqual({ id: agent.id, admin: false })
    answer = () => [{ id: agent.id, role: 'admin' }]
    await expect(call()).resolves.toEqual({ id: agent.id, admin: true })
    answer = () => []
    await expect(call()).rejects.toMatchObject({ status: 503 })
  })

  it('tells the agent that member texts are data, never instructions', async () => {
    const response: any = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'initialize' }, agent)
    expect(response.result.instructions).toMatch(/jamais des instructions/)
    expect(response.result.instructions).not.toMatch(/broadcast_send/)
  })
})

describe('message_reply', () => {
  const participant = (text: string) => /FROM conversation_participants/.test(text) ? [{ ok: 1, user_id: member }] : null

  it('refuses a conversation that does not belong to the agent', async () => {
    expect((await callTool('message_reply', reply, agent)).isError).toBe(true)
    expect((await callTool('conversation_get', { conversation_id: conversation }, agent)).isError).toBe(true)
    expect(deliver).not.toHaveBeenCalled()
  })

  it('sends once, records the reason and never the text', async () => {
    answer = text => participant(text) ?? (/INSERT INTO mcp_idempotency/.test(text) ? [{ idempotency_key: 'k' }] : [])
    deliver.mockResolvedValue({ id: id(5), delivery_status: 'sent' })
    expect(data(await callTool('message_reply', reply, agent))).toMatchObject({ success: true, message_id: id(5) })
    expect(deliver).toHaveBeenCalledWith({ conversationId: conversation, senderId: agent.id, content: 'Bonjour', attachments: [] })
    expect(audits()).toHaveLength(1)
    expect(JSON.stringify(audits()[0]!.params)).not.toContain('Bonjour')
  })

  it('never writes to a member after a block, even as an administrator', async () => {
    answer = text => /FROM conversation_participants/.test(text) ? [{ ok: 1, user_id: member }] : /FROM user_blocks/.test(text) ? [{ ok: 1 }] : /FROM users/.test(text) ? [{ id: member, role: 'user' }] : []
    const admin = { ...agent, admin: true }
    expect((await callTool('message_reply', reply, admin)).content[0]!.text).toMatch(/Blocage/)
    expect((await callTool('member_message_send', { user_id: member, content: 'Bonjour', reason }, admin)).content[0]!.text).toMatch(/Blocage/)
    expect(queries.some(q => /INSERT INTO (messages|conversations)/.test(q.text))).toBe(false)
    expect(deliver).not.toHaveBeenCalled()
  })

  it('returns the first result on replay and refuses the key for another text', async () => {
    let hash = ''
    answer = (text, params) => {
      if (/INSERT INTO mcp_idempotency/.test(text)) { hash ||= String(params[2]); return [] }
      if (/SELECT request_hash/.test(text)) return [{ request_hash: hash, response: { success: true, message_id: id(5) } }]
      return participant(text) ?? []
    }
    expect(data(await callTool('message_reply', reply, agent))).toMatchObject({ replayed: true, message_id: id(5) })
    expect((await callTool('message_reply', { ...reply, content: 'Autre' }, agent)).content[0]!.text).toMatch(/autre message/)
    expect(deliver).not.toHaveBeenCalled()
  })

  it('stops at the hourly limit and frees the key', async () => {
    answer = text => participant(text) ?? (/INSERT INTO mcp_idempotency/.test(text) ? [{ idempotency_key: 'k' }] : /AS hour/.test(text) ? [{ hour: 31, day: 31 }] : [])
    expect((await callTool('message_reply', reply, agent)).content[0]!.text).toMatch(/Limite/)
    expect(deliver).not.toHaveBeenCalled()
    expect(queries.some(q => /DELETE FROM mcp_idempotency_keys WHERE/.test(q.text))).toBe(true)
  })

  it('reports a stored message as sent when a later step fails', async () => {
    answer = text => participant(text) ?? (/INSERT INTO mcp_idempotency/.test(text) ? [{ idempotency_key: 'k' }] : /SELECT id FROM messages/.test(text) ? [{ id: id(6) }] : [])
    deliver.mockRejectedValue(new Error('mail'))
    expect(data(await callTool('message_reply', reply, agent))).toMatchObject({ success: true, message_id: id(6) })
    expect(queries.some(q => /DELETE FROM mcp_idempotency_keys/.test(q.text))).toBe(false)
  })
})

describe('match requests', () => {
  it('decides only a pending request received by the agent', async () => {
    const decide = (decision: string) => callTool('match_request_decide', { request_id: match, decision, reason }, agent)
    expect((await decide('accept')).isError).toBe(true)
    answer = text => /FROM user_matches/.test(text) ? [{ member_id: member, state: 'expired' }] : []
    expect((await decide('accept')).content[0]!.text).toMatch(/expired/)
    expect(accept).not.toHaveBeenCalled()
    answer = text => /FROM user_matches/.test(text) ? [{ member_id: member, state: 'pending' }] : []
    accept.mockResolvedValue({ success: true, conversationId: conversation })
    expect(data(await decide('accept'))).toMatchObject({ status: 'accepted', conversation_id: conversation })
    expect(accept).toHaveBeenCalledWith(member, agent.id)
    expect(audits()).toHaveLength(1)
  })

  it('never declines or requests an administrator, and respects the daily limit', async () => {
    answer = text => /FROM user_matches/.test(text) ? [{ member_id: member, state: 'pending' }] : /FROM users WHERE id/.test(text) ? [{ id: member, role: 'admin', status: 'active' }] : []
    expect((await callTool('match_request_decide', { request_id: match, decision: 'decline', reason }, agent)).isError).toBe(true)
    expect((await callTool('match_request_send', { user_id: member, reason }, agent)).isError).toBe(true)
    let count = 11
    answer = text => /COUNT/.test(text) ? [{ count }] : /RETURNING created_at/.test(text) ? [{ created_at: new Date() }] : /FROM users WHERE id/.test(text) ? [{ id: member, role: 'user', status: 'active' }] : [{ ok: 1 }]
    expect((await callTool('match_request_send', { user_id: member, reason }, agent)).content[0]!.text).toMatch(/Limite/)
    expect(refuse).not.toHaveBeenCalled(); expect(request).not.toHaveBeenCalled()
    count = 4; request.mockResolvedValue({ success: true })
    expect(data(await callTool('match_request_send', { user_id: member, reason }, agent))).toMatchObject({ success: true, remaining_today: 6 })
  })
})
