'use server'

import { z } from 'zod'
import { sql } from '@/lib/db'
import { requireModerator } from '@/lib/moderation-auth'
import type { Reply, Status, TeamBoard, TeamEvent, TeamMember, Topic, TopicInput } from '@/lib/team'

const uuid = z.string().uuid()
const body = z.string().trim().min(1).max(5000)
const status = z.enum(['open', 'in_progress', 'done'])
const assignment = z.object({
  assigneeId: uuid.nullable(),
  dueOn: z.string().date().nullable()
}).strict()
const topic = assignment.extend({
  title: z.string().trim().min(3).max(150),
  body,
  category: z.enum(['work', 'reflection', 'idea', 'event', 'organisation', 'request', 'bug', 'improvement', 'suspicion']),
  eventId: uuid.nullable()
}).strict()

const activeTeam = `role IN ('admin', 'community_moderator')
  AND COALESCE(status, 'active') = 'active' AND NOT COALESCE(is_banned, false)`
const upcoming = `publication_status = 'published'
  AND (event_date::date + COALESCE(event_time::time, TIME '23:59:59')) > (NOW() AT TIME ZONE 'Europe/Paris')`

// No member directory, email addresses, participants or event prices in this workspace.
export async function getTeamBoard(): Promise<TeamBoard> {
  const actor = await requireModerator()
  const [members, events, topics] = await Promise.all([
    sql.query<TeamMember[]>(`
      SELECT id, COALESCE(NULLIF(TRIM(name), ''), 'Équipe Joug') AS name, role
      FROM users WHERE ${activeTeam} ORDER BY role, name, id`, []),
    sql.query<TeamEvent[]>(`
      SELECT id, title, to_char(event_date::date, 'YYYY-MM-DD') AS day, to_char(event_time, 'HH24:MI') AS time
      FROM events WHERE ${upcoming} ORDER BY event_date, event_time, id`, []),
    sql.query<Topic[]>(`
      SELECT t.id, t.title, t.body, t.category, t.status, t.author_id AS "authorId",
             t.assignee_id AS "assigneeId", to_char(t.due_on, 'YYYY-MM-DD') AS "dueOn",
             e.id AS "eventId", e.title AS "eventTitle", t.created_at AS "createdAt", t.updated_at AS "updatedAt",
             (SELECT COUNT(*)::int FROM team_replies r WHERE r.topic_id = t.id) AS replies
      FROM team_topics t LEFT JOIN events e ON e.id = t.event_id AND e.publication_status = 'published'
      ORDER BY t.updated_at DESC, t.id DESC`, [])
  ])
  return { viewerId: actor.id, isAdmin: actor.role === 'admin', members, events, topics }
}

export async function getTeamReplies(topicId: string) {
  await requireModerator()
  return sql.query<Reply[]>(`
    SELECT id, author_id AS "authorId", body, created_at AS "createdAt"
    FROM team_replies WHERE topic_id = $1 ORDER BY created_at, id`, [uuid.parse(topicId)])
}

export async function createTeamTopic(input: TopicInput) {
  const actor = await requireModerator()
  const data = topic.parse(input)
  if (data.category === 'request' && actor.role !== 'admin') throw new Error('Demande réservée à l’administration')
  const [created] = await sql.query<{ id: string }[]>(`
    INSERT INTO team_topics (author_id, category, title, body, assignee_id, due_on, event_id)
    SELECT $1, $2, $3, $4, $5::uuid, $6::date, $7::uuid
    WHERE ($5::uuid IS NULL OR EXISTS (SELECT 1 FROM users WHERE id = $5 AND ${activeTeam}))
      AND ($7::uuid IS NULL OR EXISTS (SELECT 1 FROM events WHERE id = $7 AND ${upcoming}))
    RETURNING id`, [actor.id, data.category, data.title, data.body, data.assigneeId, data.dueOn, data.eventId])
  if (!created) throw new Error('Responsable ou événement indisponible')
  return created.id
}

export async function replyToTeamTopic(topicId: string, text: string) {
  const actor = await requireModerator()
  const [reply] = await sql.query<{ id: string }[]>(`
    WITH touched AS (
      UPDATE team_topics SET updated_at = NOW() WHERE id = $1 RETURNING id
    )
    INSERT INTO team_replies (topic_id, author_id, body)
    SELECT id, $2, $3 FROM touched RETURNING id`, [uuid.parse(topicId), actor.id, body.parse(text)])
  if (!reply) throw new Error('Sujet absent')
  return reply.id
}

export async function setTeamStatus(topicId: string, next: Status) {
  const actor = await requireModerator()
  const [updated] = await sql.query<{ id: string }[]>(`
    UPDATE team_topics SET status = $2, updated_at = NOW()
    WHERE id = $1 AND category <> 'partner' AND ($3::boolean OR author_id = $4 OR assignee_id = $4)
    RETURNING id`, [uuid.parse(topicId), status.parse(next), actor.role === 'admin', actor.id])
  if (!updated) throw new Error('Changement de statut indisponible')
  return updated.id
}

export async function assignTeamTopic(topicId: string, input: Pick<TopicInput, 'assigneeId' | 'dueOn'>) {
  const actor = await requireModerator()
  const data = assignment.parse(input)
  const [updated] = await sql.query<{ id: string }[]>(`
    UPDATE team_topics SET assignee_id = $2, due_on = $3, updated_at = NOW()
    WHERE id = $1 AND category <> 'partner' AND ($4::boolean OR author_id = $5)
      AND ($2::uuid IS NULL OR EXISTS (SELECT 1 FROM users WHERE id = $2 AND ${activeTeam}))
    RETURNING id`, [uuid.parse(topicId), data.assigneeId, data.dueOn, actor.role === 'admin', actor.id])
  if (!updated) throw new Error('Affectation indisponible')
  return updated.id
}
