'use server'

import { z } from 'zod'
import { sql, withTransaction } from '@/lib/db'
import { requireAdmin } from '@/lib/server-auth'
import { requireModerator } from '@/lib/moderation-auth'
import { PARTNER_VENUE_TYPES } from '@/lib/partners'
import type { Proposal } from '@/lib/team'

const proposal = z.object({
  name: z.string().trim().min(2).max(100),
  city: z.string().trim().min(2).max(80),
  kind: z.enum(PARTNER_VENUE_TYPES),
  website: z.union([z.literal(''), z.string().max(512).url().refine(value => {
    try {
      const url = new URL(value)
      return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
    } catch { return false }
  })]),
  contact: z.union([z.literal(''), z.string().email().max(254)]),
  pitch: z.string().trim().min(10).max(3000)
}).strict()

export async function getTeamProposals() {
  const actor = await requireModerator()
  return sql.query<Proposal[]>(`
    SELECT topic_id AS topic, venue_name AS name, city, venue_type AS kind, website,
      CASE WHEN $1::boolean THEN contact_email END AS contact,
      decision, reason, decision_by AS reviewer, decided_at AS date
    FROM team_partner_proposals ORDER BY (decision = 'pending') DESC, decided_at DESC, topic_id`,
  [actor.role === 'admin'])
}

export async function proposePartner(input: z.infer<typeof proposal>) {
  const actor = await requireModerator()
  const data = proposal.parse(input)
  try {
    const [row] = await sql.query<{ id: string }[]>(`
      WITH topic AS (
        INSERT INTO team_topics(author_id, category, title, body)
        VALUES ($1, 'partner', $2, $3) RETURNING id
      )
      INSERT INTO team_partner_proposals(topic_id, venue_name, venue_type, city, website, contact_email)
      SELECT id, $4, $5, $6, $7, $8 FROM topic RETURNING topic_id AS id`,
    [actor.id, 'Partenaire · ' + data.name, data.pitch, data.name, data.kind, data.city,
      data.website || null, data.contact.toLowerCase() || null])
    return { id: row.id }
  } catch (error) {
    if ((error as {code?: string}).code === '23505') return { error: 'Cette proposition est déjà en attente dans l’équipe.' }
    throw error
  }
}

export async function decidePartner(topic: string, choice: 'accepted' | 'declined', comment: string) {
  const actor = await requireAdmin()
  const id = z.string().uuid().parse(topic)
  const decision = z.enum(['accepted', 'declined']).parse(choice)
  const note = z.string().trim().min(decision === 'declined' ? 3 : 0).max(1000).parse(comment)
  return withTransaction(async client => {
    const { rows: [candidate] } = await client.query(`
      SELECT p.venue_name, p.venue_type, p.city, p.website, p.contact_email, t.body
      FROM team_partner_proposals p JOIN team_topics t ON t.id = p.topic_id
      WHERE p.topic_id = $1 AND p.decision = 'pending' AND t.category = 'partner' FOR UPDATE OF p`, [id])
    if (!candidate) return { error: 'Cette proposition a déjà été traitée ou est indisponible.' }
    let partnerId: string | null = null
    if (decision === 'accepted') {
      // Only a private partner record. Publishing a venue or contacting it is a separate admin action.
      const { rows: [partner] } = await client.query(`
        INSERT INTO partners (venue_name, venue_type, city, website, email, notes, status, created_by)
        SELECT $1, $2, $3, $4, $5, $6, 'partner', $7
        WHERE NOT EXISTS (SELECT 1 FROM partners WHERE lower(btrim(venue_name)) = lower(btrim($1))
          AND (city IS NULL OR lower(btrim(city)) = lower(btrim($3))))
        AND NOT EXISTS (SELECT 1 FROM partner_email_optouts WHERE lower(email) = lower($5))
        ON CONFLICT DO NOTHING RETURNING id`,
      [candidate.venue_name, candidate.venue_type, candidate.city, candidate.website,
        candidate.contact_email, candidate.body, actor.id])
      if (!partner) return { error: 'Fiche existante ou opposition au contact. Vérifiez le registre Partenaires avant de statuer.' }
      partnerId = partner.id
    }
    await client.query(`UPDATE team_partner_proposals SET decision = $2, decision_by = $3, decided_at = now(),
      reason = $4, partner_id = $5 WHERE topic_id = $1`, [id, decision, actor.id, note || null, partnerId])
    await client.query("UPDATE team_topics SET status = 'done', updated_at = now() WHERE id = $1", [id])
    const label = decision === 'accepted' ? 'Proposition acceptée. Fiche ajoutée au registre privé.' : 'Proposition refusée.'
    await client.query('INSERT INTO team_replies(topic_id, author_id, body) VALUES ($1, $2, $3)',
      [id, actor.id, note ? label + ' ' + note : label])
    return { error: '' }
  })
}
