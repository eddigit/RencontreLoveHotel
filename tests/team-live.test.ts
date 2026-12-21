import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

const { session, query, transaction } = vi.hoisted(() => ({ session: vi.fn(), query: vi.fn(), transaction: vi.fn() }))
vi.mock('next-auth/next', () => ({ getServerSession: session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/db', () => ({ sql: { query }, withTransaction: transaction }))

import { postToTeam, teamHistory, readTeamThrough, getTeamPulse } from '@/actions/team-stream'
import { proposePartner, decidePartner, getTeamProposals } from '@/actions/team-partners'
import { createTeamTopic, setTeamStatus, assignTeamTopic } from '@/actions/team-actions'

const mod = { id: randomUUID(), role: 'community_moderator' }
const admin = { id: randomUUID(), role: 'admin' }
const data = { name: 'Café Test', kind: 'bar' as const, website: 'https://example.test', contact: 'pro@example.test', city: 'Paris', pitch: 'Organiser une rencontre.' }
const id = randomUUID()
const request = { title: 'Une demande', body: 'Qui est libre ?', assigneeId: mod.id, dueOn: null, eventId: null, category: 'request' as const }

describe('team activity boundaries', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    session.mockResolvedValue({ user: mod })
    transaction.mockImplementation(callback => callback({ query }))
  })
  it.each([null, 'user', 'guest'])('blocks every operation for %s', async role => {
    session.mockResolvedValue(role ? { user: { ...mod, role } } : null)
    for (const call of [getTeamPulse, () => teamHistory(), () => postToTeam('texte', null), () => readTeamThrough('5'),
      getTeamProposals, () => proposePartner(data), () => decidePartner(id, 'accepted', '')]) await expect(call()).rejects.toThrow()
    expect(query).not.toHaveBeenCalled()
    expect(transaction).not.toHaveBeenCalled()
  })

  it('uses the current author, validates pagination and never advances another reader', async () => {
    query.mockResolvedValueOnce([{ id: '32' }]).mockResolvedValue([])
    expect(await postToTeam('  Bonjour  ', '5')).toBe('32')
    expect(query.mock.calls[0][1]).toEqual([mod.id, 'Bonjour', '5'])
    await readTeamThrough('32')
    expect(query.mock.calls[1][1]).toEqual([mod.id, '32'])
    expect(query.mock.calls[1][0]).toContain('team_reads.last_id < excluded.last_id')
    await teamHistory('32')
    expect(query.mock.calls[2][0]).toContain('LIMIT 50')
    await expect(teamHistory('-1')).rejects.toThrow()
    await expect(postToTeam('   ', null)).rejects.toThrow()
    await expect(postToTeam('x'.repeat(3001), null)).rejects.toThrow()
    expect(query).toHaveBeenCalledTimes(3)
  })

  it('protects administrator requests and partner review against topic controls', async () => {
    await expect(createTeamTopic(request)).rejects.toThrow()
    await expect(createTeamTopic({ ...request, category: 'partner' })).rejects.toThrow()
    await expect(decidePartner(id, 'accepted', '')).rejects.toThrow()
    expect(transaction).not.toHaveBeenCalled()
    expect(query).not.toHaveBeenCalled()
    query.mockResolvedValue([{ id }])
    await setTeamStatus(id, 'done')
    await assignTeamTopic(id, { assigneeId: mod.id, dueOn: null })
    expect(query.mock.calls.every(([sql]) => sql.includes("category <> 'partner'"))).toBe(true)
    session.mockResolvedValue({ user: admin })
    expect(await createTeamTopic(request)).toBe(id)
  })

  it('separates proposals from approval, private contact details and publication', async () => {
    query.mockResolvedValueOnce([{ id }]).mockResolvedValueOnce([])
    for (const extra of [{ decision: 'accepted' }, { website: 'javascript:void(0)' }, { kind: 'admin' }, { contact: 'bad' }]) {
      await expect(proposePartner({ ...data, ...extra } as typeof data)).rejects.toThrow()
    }
    await proposePartner(data)
    await getTeamProposals()
    expect(query.mock.calls[0][1][0]).toBe(mod.id)
    expect(query.mock.calls[0][0]).not.toMatch(/INSERT INTO partners\b|partner_venues|UPDATE users/i)
    expect(query.mock.calls[1][0]).toContain('CASE WHEN $1::boolean THEN contact_email END')
    expect(query.mock.calls[1][1]).toEqual([false])
  })

  it('only accepts a locked, pending proposal once, without publishing or sending', async () => {
    session.mockResolvedValue({ user: admin })
    query.mockResolvedValueOnce({ rows: [{}] }).mockResolvedValueOnce({ rows: [{ id }] })
    await decidePartner(id, 'accepted', 'Merci')
    const statements = query.mock.calls.map(([sql]) => sql).join(' ')
    expect(statements).toContain("p.decision = 'pending'")
    expect(statements).toContain('FOR UPDATE OF p')
    expect(statements).toContain('INSERT INTO partners')
    expect(statements).toContain('partner_email_optouts')
    expect(statements).not.toMatch(/partner_venues|partner_offers|email_send_logs|notifications|UPDATE users/)
    query.mockResolvedValueOnce({ rows: [] })
    expect((await decidePartner(id, 'accepted', '')).error).toBeTruthy()
  })

  it('requires a reason to decline and leaves the partner registry alone', async () => {
    session.mockResolvedValue({ user: admin })
    await expect(decidePartner(id, 'declined', ' ')).rejects.toThrow()
    query.mockResolvedValueOnce({ rows: [{}] })
    await decidePartner(id, 'declined', 'Hors secteur')
    expect(query.mock.calls.map(([sql]) => sql).join(' ')).not.toContain('INSERT INTO partners')
  })

  it('protects all three new tables and shares no registration identities', async () => {
    const ddl = readFileSync('migrations/20261221_team_activity.sql', 'utf8')
    for (const t of ['team_stream', 'team_reads', 'team_partner_proposals']) expect(ddl).toContain('ALTER TABLE ' + t + ' ENABLE ROW LEVEL SECURITY')
    query.mockResolvedValueOnce([{}])
    await getTeamPulse()
    expect(query.mock.calls[0][0]).toContain('r.referrer_id = $1')
    expect(query.mock.calls[0][0]).not.toMatch(/u\.email\b|u\.name|cost|payment|subscription/)
    expect(query.mock.calls[0][1]).toEqual([mod.id])
  })
})
