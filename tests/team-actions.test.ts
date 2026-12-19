import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'

const { session, query } = vi.hoisted(() => ({ session: vi.fn(), query: vi.fn() }))
vi.mock('next-auth/next', () => ({ getServerSession: session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/db', () => ({ sql: { query } }))

import { assignTeamTopic, createTeamTopic, getTeamBoard, getTeamReplies, replyToTeamTopic, setTeamStatus } from '@/actions/team-actions'

const moderator = { id: '550e8400-e29b-41d4-a716-446655440001', role: 'community_moderator' }
const admin = { id: '550e8400-e29b-41d4-a716-446655440002', role: 'admin' }
const topicId = '550e8400-e29b-41d4-a716-446655440003'
const input = { title: '  Préparer la soirée  ', category: 'event' as const, body: '  Qui accueille ?  ', assigneeId: admin.id, dueOn: '2027-01-10', eventId: null }

describe('private team collaboration', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    session.mockResolvedValue({ user: moderator })
  })

  it.each([null, 'user', 'unknown'])('refuses every read and write before SQL for role %s', async role => {
    session.mockResolvedValue(role ? { user: { id: moderator.id, role } } : null)
    for (const call of [
      getTeamBoard, () => getTeamReplies(topicId), () => createTeamTopic(input),
      () => replyToTeamTopic(topicId, 'Je peux aider'), () => setTeamStatus(topicId, 'done'),
      () => assignTeamTopic(topicId, { assigneeId: null, dueOn: null })
    ]) await expect(call()).rejects.toThrow()
    expect(query).not.toHaveBeenCalled()
  })

  it('only reads active staff and the public schedule without member, price or infrastructure data', async () => {
    query.mockResolvedValueOnce([moderator, admin]).mockResolvedValueOnce([]).mockResolvedValueOnce([])
    const result = await getTeamBoard()
    expect(result).toMatchObject({ isAdmin: false, viewerId: moderator.id, members: [moderator, admin] })
    const statements = query.mock.calls.map(([sql]) => sql).join(' ')
    expect(statements).toContain("role IN ('admin', 'community_moderator')")
    expect(statements).toContain("publication_status = 'published'")
    expect(statements).toContain("AT TIME ZONE 'Europe/Paris'")
    expect(statements).not.toMatch(/SELECT\s+\*|email|price|prix_|payment|event_participants|notifications|subscriptions|auth_logs/i)
  })

  it('uses the session author and checks assignee and event when creating a topic', async () => {
    query.mockResolvedValueOnce([{ id: topicId }])
    expect(await createTeamTopic(input)).toBe(topicId)
    expect(query.mock.calls[0][1]).toEqual([moderator.id, 'event', 'Préparer la soirée', 'Qui accueille ?', admin.id, input.dueOn, null])
    expect(query.mock.calls[0][0]).toContain("role IN ('admin', 'community_moderator')")
    expect(query.mock.calls[0][0]).toContain("publication_status = 'published'")
    query.mockResolvedValueOnce([])
    await expect(createTeamTopic(input)).rejects.toThrow('indisponible')
  })

  it('does not trust client identity, arbitrary assignments, impossible dates or malformed content', async () => {
    for (const changes of [{authorId: admin.id}, {title: ' '}, {body: 'a'.repeat(5001)}, {category:'billing'}, {dueOn:'2027-02-29'}, {assigneeId:'someone'}]) {
      await expect(createTeamTopic({ ...input, ...changes } as typeof input)).rejects.toThrow()
    }
    await expect(replyToTeamTopic(topicId, '   ')).rejects.toThrow()
    await expect(getTeamReplies('invalid')).rejects.toThrow()
    expect(query).not.toHaveBeenCalled()
  })

  it('keeps replies inside the team and checks the current role on every call', async () => {
    query.mockResolvedValueOnce([{ id: 'reply' }])
    await replyToTeamTopic(topicId, ' Je peux aider ')
    expect(query.mock.calls[0][1]).toEqual([topicId, moderator.id, 'Je peux aider'])
    expect(query.mock.calls[0][0]).toContain('INSERT INTO team_replies')
    expect(query.mock.calls[0][0]).not.toMatch(/notifications|messages|UPDATE users|UPDATE events/)
    session.mockResolvedValue({ user: { ...moderator, role: 'user' } })
    await expect(getTeamReplies(topicId)).rejects.toThrow()
    expect(query).toHaveBeenCalledOnce()
  })

  it('scopes status changes to author, assignee or admin and reassignment to author or admin', async () => {
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: topicId }])
    await expect(setTeamStatus(topicId, 'done')).rejects.toThrow()
    expect(query.mock.calls[0][1]).toEqual([topicId, 'done', false, moderator.id])
    expect(query.mock.calls[0][0]).toContain('author_id = $4 OR assignee_id = $4')
    await expect(assignTeamTopic(topicId, { assigneeId: moderator.id, dueOn: null })).rejects.toThrow()
    expect(query.mock.calls[1][0]).toContain('OR author_id = $5')
    session.mockResolvedValue({ user: admin })
    await assignTeamTopic(topicId, { assigneeId: moderator.id, dueOn: null })
    expect(query.mock.calls[2][1]).toEqual([topicId, moderator.id, null, true, admin.id])
  })

  it('keeps the team storage private and does not change existing accounts or events', () => {
    const ddl = readFileSync('migrations/20261219_team.sql', 'utf8')
    for (const table of ['team_topics', 'team_replies']) {
      expect(ddl).toContain('ALTER TABLE ' + table + ' ENABLE ROW LEVEL SECURITY')
    }
    expect(ddl).toContain('REVOKE ALL ON team_topics, team_replies FROM PUBLIC')
    expect(ddl).not.toMatch(/(UPDATE|DELETE FROM|ALTER TABLE|INSERT INTO) (users|events)\b/i)
  })
})
