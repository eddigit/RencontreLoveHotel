import { z } from 'zod'
import { sql } from '@/lib/db'
import { ACTIVE_MEMBER_SQL, AUDIENCE_CONDITIONS, AUDIENCE_FROM, EMAIL_CONSENT_SQL, HAS_PHOTO } from '@/lib/animation-audience'
import {
  audit, bool, int, obj, reason, reasonProp, str,
  type ToolDefinition
} from '@/lib/mcp/tool-kit'

/* ------------------------------------------------------------------------ */
/* Filtres de membres, partagés par la recherche, l'aperçu et l'envoi.         */
/* Chaque fragment SQL est écrit ici ; l'appelant ne fournit que des valeurs. */
/* ------------------------------------------------------------------------ */

const HAS_BIO = `NULLIF(TRIM(COALESCE(up.bio, '')), '') IS NOT NULL`
const LAST_ACTIVE = `GREATEST(u.last_seen_at, (SELECT MAX(mpd.active_day)::timestamptz FROM member_presence_days mpd WHERE mpd.user_id = u.id))`
const FROM_MEMBERS = AUDIENCE_FROM.replace(
  'SELECT profile.gender, profile.status FROM user_profiles profile',
  'SELECT profile.gender, profile.status, profile.bio FROM user_profiles profile'
)

const filterProps = {
  query: str('Pseudo (recherche partielle, insensible à la casse)'),
  email: str('Adresse e-mail exacte : retrouve le compte, l’adresse n’est jamais renvoyée'),
  profile_kind: str('Type de profil', { enum: ['women', 'men', 'couples'] }),
  has_photo: bool('Avec (true) ou sans (false) photo personnelle'),
  has_bio: bool('Avec (true) ou sans (false) présentation'),
  onboarded: bool('Inscription terminée (true) ou non (false)'),
  inactive_days: int('Sans visite depuis au moins N jours', 1, 3650),
  active_within_days: int('Venus au cours des N derniers jours', 1, 365),
  registered_within_days: int('Inscrits au cours des N derniers jours', 1, 3650),
  status: str('Statut du compte (défaut active)', { enum: ['active', 'suspended', 'banned', 'any'] })
}

const filterShape = z.object({
  query: z.string().trim().min(2).max(80).optional(),
  email: z.string().trim().email().max(254).optional(),
  profile_kind: z.enum(['women', 'men', 'couples']).optional(),
  has_photo: z.boolean().optional(),
  has_bio: z.boolean().optional(),
  onboarded: z.boolean().optional(),
  inactive_days: z.number().int().min(1).max(3650).optional(),
  active_within_days: z.number().int().min(1).max(365).optional(),
  registered_within_days: z.number().int().min(1).max(3650).optional(),
  status: z.enum(['active', 'suspended', 'banned', 'any']).default('active')
})

type Filters = z.infer<typeof filterShape>

/** $1 est réservé à l'identifiant de l'agent. Renvoie la clause WHERE et ses paramètres. */
function memberWhere(filters: Filters, agentId: string, base: string[] = []) {
  const params: unknown[] = [agentId]
  const where = [`u.id <> $1`, `COALESCE(u.role, 'user') NOT IN ('admin')`, ...base]
  const add = (fragment: (n: string) => string, value: unknown) => { params.push(value); where.push(fragment(`$${params.length}`)) }
  if (filters.status === 'active') where.push(ACTIVE_MEMBER_SQL)
  else if (filters.status === 'banned') where.push(`(COALESCE(u.is_banned, FALSE) OR u.status = 'banned')`)
  else if (filters.status === 'suspended') where.push(`u.status = 'suspended'`)
  if (filters.query) add(n => `u.name ILIKE '%' || ${n} || '%'`, filters.query.replace(/[%_\\]/g, m => `\\${m}`))
  if (filters.email) add(n => `LOWER(u.email) = LOWER(${n})`, filters.email)
  if (filters.profile_kind) where.push(AUDIENCE_CONDITIONS[filters.profile_kind])
  if (filters.has_photo !== undefined) where.push(filters.has_photo ? HAS_PHOTO : `NOT ${HAS_PHOTO}`)
  if (filters.has_bio !== undefined) where.push(filters.has_bio ? HAS_BIO : `NOT ${HAS_BIO}`)
  if (filters.onboarded !== undefined) where.push(filters.onboarded ? `u.onboarding_completed IS TRUE` : `u.onboarding_completed IS NOT TRUE`)
  if (filters.inactive_days) add(n => `COALESCE(${LAST_ACTIVE}, u.created_at) < NOW() - (${n}::int * INTERVAL '1 day')`, filters.inactive_days)
  if (filters.active_within_days) add(n => `${LAST_ACTIVE} >= NOW() - (${n}::int * INTERVAL '1 day')`, filters.active_within_days)
  if (filters.registered_within_days) add(n => `u.created_at >= NOW() - (${n}::int * INTERVAL '1 day')`, filters.registered_within_days)
  return { clause: `WHERE ${where.join('\n AND ')}`, params }
}

async function audienceCounts(filters: Filters, agentId: string) {
  const { clause, params } = memberWhere(filters, agentId)
  const [row] = await sql.query<Array<{ total: number; email_consenting: number; email_blocked: number; with_photo: number; with_bio: number; onboarded: number }>>(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE ${EMAIL_CONSENT_SQL})::int AS email_consenting,
            COUNT(*) FILTER (WHERE es.hit IS NOT NULL)::int AS email_blocked,
            COUNT(*) FILTER (WHERE ${HAS_PHOTO})::int AS with_photo,
            COUNT(*) FILTER (WHERE ${HAS_BIO})::int AS with_bio,
            COUNT(*) FILTER (WHERE u.onboarding_completed IS TRUE)::int AS onboarded
     ${FROM_MEMBERS} ${clause}`, params
  )
  return row!
}

/** Une annonce de l'agent au plus par période, pour ne pas lasser les membres. */
const BROADCAST_COOLDOWN_HOURS = 20
const BROADCAST_MAX_RECIPIENTS = 2000

export const growthTools: ToolDefinition[] = [
  {
    name: 'members_search',
    description: 'Recherche et segmentation des membres (sans e-mail) : par pseudo, par adresse exacte, ou par critères (profil incomplet, sans photo, inactifs depuis N jours, nouveaux…). Renvoie le total, la répartition et une liste triée par dernière activité.',
    inputSchema: obj({ ...filterProps, limit: int('Nombre de membres listés (défaut 25)', 1, 200) }),
    writes: false,
    schema: filterShape.extend({ limit: z.number().int().min(1).max(200).default(25) }).strict(),
    run: async ({ limit: max, ...filters }, agent) => {
      const { clause, params } = memberWhere(filters, agent.id)
      const counts = await audienceCounts(filters, agent.id)
      const members = await sql.query(
        `SELECT u.id, u.name, u.status, COALESCE(u.is_banned, FALSE) AS is_banned, u.created_at,
                ${LAST_ACTIVE} AS last_active_at, u.onboarding_completed,
                up.gender, up.status AS profile_kind, (${HAS_PHOTO}) AS has_photo, (${HAS_BIO}) AS has_bio,
                (SELECT COUNT(*)::int FROM moderation_queue q WHERE q.user_id = u.id) AS moderation_cases
         ${FROM_MEMBERS} ${clause}
         ORDER BY ${LAST_ACTIVE} DESC NULLS LAST, u.created_at DESC
         LIMIT ${max}`, params
      )
      return { counts, members }
    }
  },
  {
    name: 'broadcast_preview',
    description: 'Avant une annonce : combien de membres recevraient une notification dans l’application avec ces critères, et combien ont accepté les actualités par e-mail. Ne contacte personne.',
    inputSchema: obj(filterProps),
    writes: false,
    schema: filterShape.strict(),
    run: async (filters, agent) => {
      const counts = await audienceCounts({ ...filters, status: 'active' }, agent.id)
      const [last] = await sql.query<Array<{ created_at: string }>>(
        `SELECT created_at FROM member_broadcasts WHERE created_by = $1 ORDER BY created_at DESC LIMIT 1`, [agent.id]
      )
      return {
        in_app_recipients: counts.total,
        email_consenting: counts.email_consenting,
        email_blocked_bounce_or_complaint: counts.email_blocked,
        email_note: 'L’envoi par e-mail n’est pas ouvert à l’agent : il se fait depuis l’écran Animation par un administrateur.',
        last_agent_broadcast_at: last?.created_at ?? null,
        cooldown_hours: BROADCAST_COOLDOWN_HOURS,
        max_recipients: BROADCAST_MAX_RECIPIENTS
      }
    }
  },
  {
    name: 'broadcast_send',
    description: `Annonce dans l’application (notification dans la cloche, sans e-mail ni SMS) aux membres actifs correspondant aux critères. Recopier expected_recipients depuis broadcast_preview : l’envoi est refusé si le public a changé. Une annonce de l’agent toutes les ${BROADCAST_COOLDOWN_HOURS} h au plus, ${BROADCAST_MAX_RECIPIENTS} destinataires au plus.`,
    inputSchema: obj({
      ...filterProps,
      title: str('Titre (3 à 120 caractères)'),
      body: str('Texte (8 à 600 caractères)'),
      link: str('Page ouverte au clic, chemin du site (ex. /events, /profile/edit)'),
      expected_recipients: int('Nombre annoncé par broadcast_preview', 1, BROADCAST_MAX_RECIPIENTS),
      reason: reasonProp
    }, ['title', 'body', 'expected_recipients', 'reason']),
    writes: true,
    schema: filterShape.extend({
      title: z.string().trim().min(3).max(120),
      body: z.string().trim().min(8).max(600),
      link: z.string().trim().regex(/^\/[A-Za-z0-9/_\-?=&.#]*$/, 'Chemin interne attendu, commençant par /').max(200).default('/notifications'),
      expected_recipients: z.number().int().min(1).max(BROADCAST_MAX_RECIPIENTS),
      reason
    }).strict(),
    run: async ({ title, body, link, expected_recipients, reason: why, ...rawFilters }, agent) => {
      if (rawFilters.email || rawFilters.query) throw new Error('Une annonce vise un groupe : pour un membre précis, utilisez member_message_send.')
      const filters = { ...rawFilters, status: 'active' as const }
      const [recent] = await sql.query<Array<{ created_at: string }>>(
        `SELECT created_at FROM member_broadcasts WHERE created_by = $1 AND created_at >= NOW() - ($2::int * INTERVAL '1 hour') LIMIT 1`,
        [agent.id, BROADCAST_COOLDOWN_HOURS]
      )
      if (recent) throw new Error(`Une annonce a déjà été envoyée le ${recent.created_at} : attendre ${BROADCAST_COOLDOWN_HOURS} h entre deux annonces.`)
      const counts = await audienceCounts(filters, agent.id)
      if (counts.total === 0) throw new Error('Aucun destinataire avec ces critères.')
      if (counts.total > BROADCAST_MAX_RECIPIENTS) throw new Error(`Public trop large (${counts.total}) : ${BROADCAST_MAX_RECIPIENTS} au plus.`)
      if (Math.abs(counts.total - expected_recipients) > Math.max(5, expected_recipients * 0.05)) {
        throw new Error(`Le public a changé : ${counts.total} destinataires au lieu de ${expected_recipients}. Refaire broadcast_preview.`)
      }
      const [history] = await sql.query<Array<{ id: string }>>(
        `INSERT INTO member_broadcasts (created_by, audience, template_id, title, channels, internal_sent_count, internal_failed, email_sent_count, email_failed_count, email_skipped_count)
         VALUES ($1, $2, 'mcp_agent', $3, ARRAY['internal']::text[], 0, FALSE, 0, 0, 0) RETURNING id`,
        [agent.id, JSON.stringify(filters).slice(0, 500), title]
      )
      const { clause, params } = memberWhere(filters, agent.id)
      const base = params.length
      const inserted = await sql.query<Array<{ id: string }>>(
        `INSERT INTO notifications (user_id, type, title, description, link, priority, category, audience, metadata, created_by, read)
         SELECT u.id, 'admin_broadcast', $${base + 1}, $${base + 2}, $${base + 3}, 'normal', 'admin_broadcast', 'user',
                jsonb_build_object('source', 'mcp_agent_broadcast', 'broadcastId', $${base + 4}::text), $1, FALSE
         ${FROM_MEMBERS} ${clause}
         RETURNING id`,
        [...params, title, body, link, history!.id]
      )
      await sql.query('UPDATE member_broadcasts SET internal_sent_count = $2 WHERE id = $1', [history!.id, inserted.length])
      await audit(agent, 'broadcast_send', 'member_broadcast', history!.id, why, { recipients: inserted.length, filters, link })
      return { success: true, broadcast_id: history!.id, notified: inserted.length }
    }
  },
  {
    name: 'broadcast_history',
    description: 'Dernières annonces et campagnes envoyées (écran Animation et agent), avec le nombre de destinataires.',
    inputSchema: obj({ limit: int('Nombre (défaut 20)', 1, 100) }),
    writes: false,
    schema: z.object({ limit: z.number().int().min(1).max(100).default(20) }).strict(),
    run: async ({ limit: max }) => sql.query(
      `SELECT b.id, b.created_at, u.name AS sent_by, b.template_id, b.title, b.audience, b.channels,
              b.internal_sent_count, b.email_sent_count, b.email_failed_count, b.email_skipped_count
       FROM member_broadcasts b LEFT JOIN users u ON u.id = b.created_by
       ORDER BY b.created_at DESC LIMIT $1`, [max]
    )
  },
  {
    name: 'stats_timeseries',
    description: 'Tendances semaine par semaine (lundi, heure de Paris) : inscriptions, inscriptions terminées, membres actifs, messages, conversations, demandes et acceptations de mise en relation, inscriptions aux événements, publications du mur. Plus un état actuel de la complétude des profils et des parrainages.',
    inputSchema: obj({ weeks: int('Nombre de semaines (défaut 12)', 2, 104) }),
    writes: false,
    schema: z.object({ weeks: z.number().int().min(2).max(104).default(12) }).strict(),
    run: async ({ weeks }) => {
      const series = await sql.query(
        `WITH w AS (
           SELECT generate_series(date_trunc('week', (NOW() AT TIME ZONE 'Europe/Paris')) - (($1::int - 1) * INTERVAL '1 week'),
                                  date_trunc('week', (NOW() AT TIME ZONE 'Europe/Paris')), INTERVAL '1 week') AS start
         )
         SELECT TO_CHAR(w.start, 'YYYY-MM-DD') AS week,
           (SELECT COUNT(*) FROM users u WHERE (u.created_at AT TIME ZONE 'Europe/Paris') >= w.start AND (u.created_at AT TIME ZONE 'Europe/Paris') < w.start + INTERVAL '1 week')::int AS registrations,
           (SELECT COUNT(*) FROM users u WHERE (u.created_at AT TIME ZONE 'Europe/Paris') >= w.start AND (u.created_at AT TIME ZONE 'Europe/Paris') < w.start + INTERVAL '1 week' AND u.onboarding_completed IS TRUE)::int AS registrations_completed,
           (SELECT COUNT(DISTINCT x.uid) FROM (
              SELECT mpd.user_id AS uid FROM member_presence_days mpd WHERE mpd.active_day >= w.start::date AND mpd.active_day < (w.start + INTERVAL '1 week')::date
              UNION SELECT m.sender_id FROM messages m WHERE (m.created_at AT TIME ZONE 'Europe/Paris') >= w.start AND (m.created_at AT TIME ZONE 'Europe/Paris') < w.start + INTERVAL '1 week'
              UNION SELECT e.actor_user_id FROM product_activity_events e WHERE (e.created_at AT TIME ZONE 'Europe/Paris') >= w.start AND (e.created_at AT TIME ZONE 'Europe/Paris') < w.start + INTERVAL '1 week'
            ) x)::int AS active_members,
           (SELECT COUNT(*) FROM messages m WHERE (m.created_at AT TIME ZONE 'Europe/Paris') >= w.start AND (m.created_at AT TIME ZONE 'Europe/Paris') < w.start + INTERVAL '1 week')::int AS messages,
           (SELECT COUNT(*) FROM conversations c WHERE (c.created_at AT TIME ZONE 'Europe/Paris') >= w.start AND (c.created_at AT TIME ZONE 'Europe/Paris') < w.start + INTERVAL '1 week')::int AS conversations_started,
           (SELECT COUNT(*) FROM user_matches mt WHERE (mt.created_at AT TIME ZONE 'Europe/Paris') >= w.start AND (mt.created_at AT TIME ZONE 'Europe/Paris') < w.start + INTERVAL '1 week')::int AS match_requests,
           (SELECT COUNT(*) FROM user_matches mt WHERE mt.accepted_at IS NOT NULL AND (mt.accepted_at AT TIME ZONE 'Europe/Paris') >= w.start AND (mt.accepted_at AT TIME ZONE 'Europe/Paris') < w.start + INTERVAL '1 week')::int AS matches_accepted,
           (SELECT COUNT(*) FROM event_participants p WHERE (p.joined_at AT TIME ZONE 'Europe/Paris') >= w.start AND (p.joined_at AT TIME ZONE 'Europe/Paris') < w.start + INTERVAL '1 week')::int AS event_signups,
           (SELECT COUNT(*) FROM wall_posts wp WHERE (wp.created_at AT TIME ZONE 'Europe/Paris') >= w.start AND (wp.created_at AT TIME ZONE 'Europe/Paris') < w.start + INTERVAL '1 week')::int AS wall_posts
         FROM w ORDER BY w.start`, [weeks]
      )
      const [completeness] = await sql.query(
        `SELECT COUNT(*)::int AS active_members,
                COUNT(*) FILTER (WHERE ${HAS_PHOTO})::int AS with_photo,
                COUNT(*) FILTER (WHERE ${HAS_BIO})::int AS with_bio,
                COUNT(*) FILTER (WHERE u.onboarding_completed IS TRUE)::int AS onboarded,
                COUNT(*) FILTER (WHERE ${HAS_PHOTO} AND ${HAS_BIO} AND u.onboarding_completed IS TRUE)::int AS complete,
                COUNT(*) FILTER (WHERE ${EMAIL_CONSENT_SQL})::int AS email_consenting,
                COUNT(*) FILTER (WHERE ${LAST_ACTIVE} >= NOW() - INTERVAL '30 days')::int AS active_30_days
         ${FROM_MEMBERS} WHERE ${ACTIVE_MEMBER_SQL}`, ['00000000-0000-0000-0000-000000000000']
      )
      const [referrals] = await sql.query(
        `SELECT (SELECT COUNT(*) FROM member_referral_codes)::int AS referral_codes,
                (SELECT COUNT(*) FROM member_referrals)::int AS referred_members,
                (SELECT COUNT(*) FROM member_referrals WHERE created_at >= NOW() - INTERVAL '30 days')::int AS referred_30_days`
      )
      return {
        weeks: series,
        profile_completeness_now: completeness,
        acquisition: { ...referrals, note: 'Pas de suivi UTM ni de source d’inscription en base : seul le parrainage est mesuré.' }
      }
    }
  }
]

