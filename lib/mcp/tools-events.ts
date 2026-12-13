import { z } from 'zod'
import { sql } from '@/lib/db'
import {
  audit, idProp, int, obj, reason, reasonProp, str, uuid,
  type ToolDefinition
} from '@/lib/mcp/tool-kit'

/**
 * Événements (sorties) : mêmes règles que l'écran d'administration
 * (actions/event-actions.ts). Un événement créé par l'agent naît en brouillon
 * (pending_review, invisible des membres) ; event_set_publication le publie.
 */
const EXPERIENCES = ['jacuzzi', 'open_curtains', 'libertine'] as const
const EVENT_MOMENT = `(e.event_date::date + COALESCE(e.event_time::time, TIME '23:59:59'))`
const NOW_PARIS = `(NOW() AT TIME ZONE 'Europe/Paris')`

function capacityFor(type: typeof EXPERIENCES[number], requested?: number) {
  if (type === 'libertine') {
    if (!requested || requested < 1) throw new Error('Sortie du cercle : indiquez le nombre de places convenu avec le lieu.')
    return requested
  }
  const max = type === 'jacuzzi' ? 4 : 3
  const capacity = requested || max
  if (capacity < 2 || capacity > max) {
    throw new Error(type === 'jacuzzi' ? 'Apéro jacuzzi : de 2 à 4 couples.' : 'Rideaux ouverts : de 2 à 3 chambres.')
  }
  return capacity
}

function splitDateTime(value: string) {
  const match = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(value.trim())
  if (!match) throw new Error('Date invalide : format attendu AAAA-MM-JJ ou AAAA-MM-JJTHH:MM (heure de Paris).')
  return { date: match[1], time: match[2] ? `${match[2]}:${match[3]}:00` : '20:00:00' }
}

const eventFields = {
  title: str('Titre (3 à 120 caractères)'),
  description: str('Présentation (2000 caractères max)'),
  conditions: str('Conditions de participation (1000 caractères max)'),
  location: str('Lieu affiché (ex. Love Hotel Châtelet)'),
  venue: str('Établissement', { enum: ['pigalle', 'chatelet'] }),
  starts_at: str('Date et heure de Paris : AAAA-MM-JJTHH:MM'),
  max_participants: int('Places', 1, 500),
  image: str('URL https de l’image (facultatif)'),
  booking_confirmed: { type: 'boolean', description: 'Réservation confirmée auprès du lieu (rideaux ouverts : référence obligatoire)' },
  booking_reference: str('Référence de réservation')
}

const eventShape = {
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().max(2000).optional(),
  conditions: z.string().trim().max(1000).optional(),
  location: z.string().trim().min(2).max(160),
  venue: z.enum(['pigalle', 'chatelet']).optional(),
  starts_at: z.string(),
  max_participants: z.number().int().min(1).max(500).optional(),
  image: z.string().url().startsWith('https://').optional(),
  booking_confirmed: z.boolean().optional(),
  booking_reference: z.string().trim().max(120).optional()
}

export const eventTools: ToolDefinition[] = [
  {
    name: 'events_list',
    description: 'Événements, avec le nombre d’inscrits et de places. upcoming (défaut) : à venir ; past : passés ; all : tous. Inclut les brouillons et refusés.',
    inputSchema: obj({
      scope: str('Période', { enum: ['upcoming', 'past', 'all'] }),
      publication_status: str('Filtre', { enum: ['published', 'pending_review', 'rejected'] }),
      limit: int('Nombre maximum (défaut 30)', 1, 100)
    }),
    writes: false,
    schema: z.object({
      scope: z.enum(['upcoming', 'past', 'all']).default('upcoming'),
      publication_status: z.enum(['published', 'pending_review', 'rejected']).optional(),
      limit: z.number().int().min(1).max(100).default(30)
    }).strict(),
    run: async ({ scope, publication_status, limit: max }) => sql.query(
      `SELECT e.id, e.title, e.experience_type, e.location, e.venue, TO_CHAR(e.event_date, 'YYYY-MM-DD') AS date, e.event_time AS time,
              e.publication_status, e.created_by_role, e.max_participants, e.booking_confirmed,
              (SELECT COUNT(*)::int FROM event_participants p WHERE p.event_id = e.id AND p.status = 'accepted') AS participants,
              e.created_at
       FROM events e
       WHERE ($1 = 'all' OR ($1 = 'upcoming' AND ${EVENT_MOMENT} > ${NOW_PARIS}) OR ($1 = 'past' AND ${EVENT_MOMENT} <= ${NOW_PARIS}))
         AND ($2::text IS NULL OR e.publication_status = $2)
       ORDER BY CASE WHEN $1 = 'upcoming' THEN ${EVENT_MOMENT} END ASC, ${EVENT_MOMENT} DESC
       LIMIT $3`, [scope, publication_status ?? null, max]
    )
  },
  {
    name: 'event_get',
    description: 'Fiche complète d’un événement et liste des participants (pseudonyme, type de profil, statut, date d’inscription ; jamais l’e-mail).',
    inputSchema: obj({ event_id: idProp('de l’événement') }, ['event_id']),
    writes: false,
    schema: z.object({ event_id: uuid }).strict(),
    run: async ({ event_id }) => {
      const [event] = await sql.query(
        `SELECT e.*, TO_CHAR(e.event_date, 'YYYY-MM-DD') AS date, cu.name AS creator_name
         FROM events e LEFT JOIN users cu ON cu.id = e.creator_id WHERE e.id = $1`, [event_id]
      )
      if (!event) throw new Error('Événement introuvable.')
      const participants = await sql.query(
        `SELECT p.user_id, u.name, up.gender, up.status AS profile_kind, p.status, p.joined_at
         FROM event_participants p JOIN users u ON u.id = p.user_id
         LEFT JOIN user_profiles up ON up.user_id = p.user_id
         WHERE p.event_id = $1 ORDER BY p.joined_at`, [event_id]
      )
      return { event, participants }
    }
  },
  {
    name: 'event_create',
    description: 'Crée un événement au nom de l’équipe Joug. Formats : jacuzzi (apéro jacuzzi, 2 à 4 couples), open_curtains (rideaux ouverts, 2 à 3 chambres), libertine (sortie du cercle, places convenues avec le lieu). Il naît en brouillon invisible des membres, sauf publish=true.',
    inputSchema: obj({
      experience_type: str('Format', { enum: [...EXPERIENCES] }),
      ...eventFields,
      publish: { type: 'boolean', description: 'Publier tout de suite (défaut false : brouillon)' },
      reason: reasonProp
    }, ['experience_type', 'title', 'location', 'starts_at', 'reason']),
    writes: true,
    schema: z.object({ experience_type: z.enum(EXPERIENCES), ...eventShape, publish: z.boolean().default(false), reason }).strict(),
    run: async (input, agent) => {
      const { date, time } = splitDateTime(input.starts_at)
      if (new Date(`${date}T${time}`) < new Date(Date.now() - 86_400_000)) throw new Error('La date est déjà passée.')
      const capacity = capacityFor(input.experience_type, input.max_participants)
      if (input.experience_type === 'open_curtains' && input.booking_confirmed && !input.booking_reference) {
        throw new Error('Rideaux ouverts confirmé : la référence de réservation est obligatoire.')
      }
      const [event] = await sql.query<Array<{ id: string; publication_status: string }>>(
        `INSERT INTO events (title, description, conditions, location, venue, event_date, event_time, image, category, experience_type,
                             max_participants, creator_id, created_by_role, publication_status, booking_confirmed, booking_reference,
                             price, prix_personne_seule, prix_couple, payment_mode)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9, $10, $11, 'admin', $12, $13, $14, 0, 0, 0, 'sur_place')
         RETURNING id, publication_status`,
        [input.title, input.description ?? null, input.conditions ?? null, input.location, input.venue ?? null, date, time, input.image ?? null,
         input.experience_type, capacity, agent.id, input.publish ? 'published' : 'pending_review', Boolean(input.booking_confirmed), input.booking_reference ?? null]
      )
      await audit(agent, 'event_create', 'event', event!.id, input.reason, { experience_type: input.experience_type, publication_status: event!.publication_status })
      return { success: true, event_id: event!.id, publication_status: event!.publication_status }
    }
  },
  {
    name: 'event_update',
    description: 'Modifie un événement (champs fournis uniquement). Le format ne change pas après création. Pour publier, dépublier ou refuser : event_set_publication.',
    inputSchema: obj({ event_id: idProp('de l’événement'), ...eventFields, reason: reasonProp }, ['event_id', 'reason']),
    writes: true,
    schema: z.object({
      event_id: uuid,
      ...Object.fromEntries(Object.entries(eventShape).map(([key, schema]) => [key, (schema as z.ZodTypeAny).optional()])),
      reason
    }).strict(),
    run: async (input, agent) => {
      const [existing] = await sql.query<Array<{ experience_type: string | null; booking_reference: string | null }>>(
        'SELECT experience_type, booking_reference FROM events WHERE id = $1', [input.event_id]
      )
      if (!existing) throw new Error('Événement introuvable.')
      const when = input.starts_at ? splitDateTime(input.starts_at) : null
      const capacity = input.max_participants !== undefined && EXPERIENCES.includes(existing.experience_type as any)
        ? capacityFor(existing.experience_type as typeof EXPERIENCES[number], input.max_participants)
        : input.max_participants ?? null
      if (existing.experience_type === 'open_curtains' && input.booking_confirmed && !(input.booking_reference || existing.booking_reference)) {
        throw new Error('Rideaux ouverts confirmé : la référence de réservation est obligatoire.')
      }
      const [row] = await sql.query<Array<{ id: string }>>(
        `UPDATE events SET
           title = COALESCE($2, title), description = COALESCE($3, description), conditions = COALESCE($4, conditions),
           location = COALESCE($5, location), venue = COALESCE($6, venue), event_date = COALESCE($7::date, event_date),
           event_time = COALESCE($8::time, event_time), image = COALESCE($9, image), max_participants = COALESCE($10, max_participants),
           booking_confirmed = COALESCE($11, booking_confirmed), booking_reference = COALESCE($12, booking_reference), updated_at = NOW()
         WHERE id = $1 RETURNING id`,
        [input.event_id, input.title ?? null, input.description ?? null, input.conditions ?? null, input.location ?? null, input.venue ?? null,
         when?.date ?? null, when?.time ?? null, input.image ?? null, capacity, input.booking_confirmed ?? null, input.booking_reference ?? null]
      )
      const { event_id, reason: why, ...changed } = input
      await audit(agent, 'event_update', 'event', row!.id, why, { fields: Object.keys(changed) })
      return { success: true, event_id }
    }
  },
  {
    name: 'event_set_publication',
    description: 'Publie (published), repasse en brouillon (pending_review) ou refuse (rejected, avec note visible du créateur) un événement.',
    inputSchema: obj({
      event_id: idProp('de l’événement'),
      publication_status: str('Nouvel état', { enum: ['published', 'pending_review', 'rejected'] }),
      note: str('Note de modération (obligatoire pour rejected)'),
      reason: reasonProp
    }, ['event_id', 'publication_status', 'reason']),
    writes: true,
    schema: z.object({ event_id: uuid, publication_status: z.enum(['published', 'pending_review', 'rejected']), note: z.string().trim().max(1000).optional(), reason }).strict(),
    run: async ({ event_id, publication_status, note, reason: why }, agent) => {
      if (publication_status === 'rejected' && !note) throw new Error('Un refus exige une note de modération.')
      const [row] = await sql.query<Array<{ id: string }>>(
        `UPDATE events SET publication_status = $2, moderation_note = COALESCE($3, moderation_note),
                moderated_by = $4, moderated_at = NOW(), updated_at = NOW()
         WHERE id = $1 RETURNING id`, [event_id, publication_status, note ?? null, agent.id]
      )
      if (!row) throw new Error('Événement introuvable.')
      await audit(agent, 'event_set_publication', 'event', event_id, why, { publication_status })
      return { success: true, publication_status }
    }
  }
]
