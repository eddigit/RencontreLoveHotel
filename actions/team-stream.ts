'use server'

import { z } from 'zod'
import { requireModerator } from '@/lib/moderation-auth'
import { sql } from '@/lib/db'
import type { Entry, Pulse } from '@/lib/team'

const cursor = z.string().regex(/^[1-9]\d{0,17}$/)
export async function getTeamPulse() {
  const { id } = await requireModerator()
  const [summary] = await sql.query<Pulse[]>(`
    WITH seen AS (SELECT coalesce((SELECT last_id FROM team_reads WHERE user_id = $1), 0) AS n)
    SELECT (SELECT coalesce(max(id), 0)::text FROM team_stream) AS last,
      seen.n::text AS seen,
      (SELECT count(*)::int FROM team_stream WHERE id > seen.n AND author_id IS DISTINCT FROM $1) AS unread,
      (SELECT count(*)::int FROM team_topics WHERE assignee_id = $1 AND status <> 'done') AS assigned,
      (SELECT count(*)::int FROM team_topics WHERE category = 'request' AND status <> 'done') AS requests,
      (SELECT count(*)::int FROM team_partner_proposals WHERE decision = 'pending') AS pending,
      (SELECT coalesce(max(updated_at)::text, '') FROM team_topics) AS changed,
      count(r.referee_id)::int AS referrals,
      count(r.referee_id) FILTER (WHERE r.created_at >= now() - interval '7 days')::int AS recent,
      count(r.referee_id) FILTER (WHERE u.email_verified IS TRUE)::int AS verified
    FROM seen LEFT JOIN member_referrals r ON r.referrer_id = $1
    LEFT JOIN users u ON u.id = r.referee_id GROUP BY seen.n`, [id])
  return summary
}

export async function teamHistory(before: string | null = null) {
  await requireModerator()
  return sql.query<Entry[]>(`
    SELECT s.id::text AS id, s.author_id AS author, s.created_at AS date,
      s.topic_id AS topic, t.title, coalesce(s.body, r.body, t.body) AS body,
      left(coalesce(p.body, pr.body, pt.title), 140) AS quote
    FROM team_stream s LEFT JOIN team_topics t ON s.topic_id = t.id
    LEFT JOIN team_replies r ON r.id = s.reply_id
    LEFT JOIN team_stream p ON p.id = s.parent_id
    LEFT JOIN team_replies pr ON pr.id = p.reply_id LEFT JOIN team_topics pt ON pt.id = p.topic_id
    WHERE ($1::bigint IS NULL OR s.id < $1::bigint)
    ORDER BY s.id DESC LIMIT 50`, [cursor.nullable().parse(before)])
}

export async function postToTeam(text: string, parent: string | null) {
  const actor = await requireModerator()
  const [entry] = await sql.query<{ id: string }[]>(`
    INSERT INTO team_stream(author_id, body, parent_id)
    VALUES ($1, $2, $3::bigint) RETURNING id::text`,
  [actor.id, z.string().trim().min(1).max(3000).parse(text), cursor.nullable().parse(parent)])
  return entry.id
}

export async function readTeamThrough(last: string) {
  const actor = await requireModerator()
  await sql.query(`
    INSERT INTO team_reads(user_id, last_id) SELECT $1, id FROM team_stream WHERE id = $2::bigint
    ON CONFLICT (user_id) DO UPDATE SET last_id = excluded.last_id
    WHERE team_reads.last_id < excluded.last_id`, [actor.id, cursor.parse(last)])
}
