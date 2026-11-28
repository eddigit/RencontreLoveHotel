'use server'

import { sql } from '@/lib/db'
import { requireAdmin } from '@/lib/server-auth'
import {
  createPartnerTransport,
  isPartnerMailerConfigured,
  optOutUrl,
  sendPartnerMail,
  type PartnerTransport
} from '@/lib/partner-mailer'
import {
  DEFAULT_PARTNER_TEMPLATES,
  PARTNER_AMBIANCES,
  PARTNER_BULK_MAX_RECIPIENTS,
  PARTNER_DAILY_EMAIL_CAP,
  PARTNER_EMAIL_STATUSES,
  PARTNER_OFFER_STATUSES,
  PARTNER_STATUSES,
  PARTNER_VENUE_STATUSES,
  PARTNER_VENUE_TYPES,
  parsePartnerImport,
  partnerTemplateValues,
  renderPartnerTemplate,
  validateOfferInput,
  validatePartnerInput,
  validateTemplateInput,
  validateVenueInput,
  type Partner,
  type PartnerEmailLogEntry,
  type PartnerEmailTemplate,
  type PartnerImportError,
  type PartnerOffer,
  type PartnerStatus,
  type PartnerVenue,
  type PartnerVenueType
} from '@/lib/partners'

export type PartnerActionResult<T = undefined> = { ok: true; value: T } | { ok: false; error: string }

export type PartnerDetail = {
  partner: Partner
  venue: PartnerVenue | null
  offers: PartnerOffer[]
  emails: PartnerEmailLogEntry[]
}

export type PartnerMailStatus = {
  configured: boolean
  sentToday: number
  dailyCap: number
  remainingToday: number
}

export type PartnerSendOutcome = {
  sent: number
  failed: number
  skipped: number
  reason?: 'smtp_unconfigured' | 'daily_cap' | 'unknown_template'
  details: Array<{ partnerId: string; venueName: string; status: 'sent' | 'failed' | 'skipped'; reason?: string }>
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TEMPLATE_KEY = /^[a-z0-9_]{1,64}$/

const PARTNER_COLUMNS = `
  p.id, p.venue_name, p.venue_type, p.contact_name, p.email, p.phone, p.city, p.website, p.notes,
  p.status, p.last_contacted_at, to_char(p.next_follow_up_on, 'YYYY-MM-DD') AS next_follow_up_on,
  p.created_at, p.updated_at,
  EXISTS (SELECT 1 FROM partner_email_optouts o WHERE o.email = lower(p.email)) AS opted_out
`

const iso = (value: unknown) => value ? new Date(value as string).toISOString() : null
const str = (value: unknown) => value === null || value === undefined ? null : String(value)
const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? value as T : fallback

function mapPartner (row: any): Partner {
  return {
    id: String(row.id),
    venueName: String(row.venue_name ?? ''),
    venueType: oneOf(row.venue_type, PARTNER_VENUE_TYPES, 'other'),
    contactName: str(row.contact_name),
    email: str(row.email),
    phone: str(row.phone),
    city: str(row.city),
    website: str(row.website),
    notes: str(row.notes),
    status: oneOf(row.status, PARTNER_STATUSES, 'to_contact'),
    lastContactedAt: iso(row.last_contacted_at),
    nextFollowUpOn: str(row.next_follow_up_on),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    optedOut: Boolean(row.opted_out)
  }
}

function mapVenue (row: any): PartnerVenue {
  return {
    id: String(row.id),
    partnerId: String(row.partner_id),
    description: str(row.description),
    address: str(row.address),
    openingHours: str(row.opening_hours),
    ambiance: oneOf(row.ambiance, PARTNER_AMBIANCES, 'both'),
    photoUrls: Array.isArray(row.photo_urls) ? row.photo_urls.map(String) : [],
    status: oneOf(row.status, PARTNER_VENUE_STATUSES, 'draft'),
    updatedAt: iso(row.updated_at)
  }
}

function mapOffer (row: any): PartnerOffer {
  return {
    id: String(row.id),
    partnerId: String(row.partner_id),
    title: String(row.title ?? ''),
    description: str(row.description),
    promoCode: str(row.promo_code),
    validFrom: str(row.valid_from),
    validUntil: str(row.valid_until),
    status: oneOf(row.status, PARTNER_OFFER_STATUSES, 'draft'),
    updatedAt: iso(row.updated_at)
  }
}

function mapTemplate (row: any): PartnerEmailTemplate {
  return {
    key: String(row.key),
    name: String(row.name ?? row.key),
    subject: String(row.subject ?? ''),
    body: String(row.body ?? ''),
    updatedAt: iso(row.updated_at)
  }
}

function mapLog (row: any): PartnerEmailLogEntry {
  return {
    id: String(row.id),
    templateKey: str(row.template_key),
    subject: str(row.subject),
    status: oneOf(row.status, PARTNER_EMAIL_STATUSES, 'failed'),
    error: str(row.error),
    sentAt: iso(row.sent_at)
  }
}

function isUniqueViolation (error: unknown) {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505'
}

const DUPLICATE_EMAIL = 'Un partenaire utilise déjà cette adresse email.'

// ---------------------------------------------------------------------------
// Partners

export async function listPartners (input: { status?: string; type?: string; search?: string } = {}): Promise<Partner[]> {
  await requireAdmin()
  const status = PARTNER_STATUSES.includes(input.status as PartnerStatus) ? input.status : null
  const type = PARTNER_VENUE_TYPES.includes(input.type as PartnerVenueType) ? input.type : null
  const search = String(input.search ?? '').trim().slice(0, 120)
  const pattern = search ? `%${search.replace(/[\\%_]/g, char => `\\${char}`)}%` : null
  const rows = await sql.query<any[]>(`
    SELECT ${PARTNER_COLUMNS}
    FROM partners p
    WHERE ($1::text IS NULL OR p.status = $1)
      AND ($2::text IS NULL OR p.venue_type = $2)
      AND ($3::text IS NULL OR p.venue_name ILIKE $3 OR p.email ILIKE $3 OR p.city ILIKE $3 OR p.contact_name ILIKE $3)
    ORDER BY p.next_follow_up_on ASC NULLS LAST, p.updated_at DESC
    LIMIT 500
  `, [status, type, pattern])
  return rows.map(mapPartner)
}

export async function getPartnerDetail (partnerId: string): Promise<PartnerDetail | null> {
  await requireAdmin()
  if (!UUID.test(String(partnerId))) return null
  const [partnerRows, venueRows, offerRows, logRows] = await Promise.all([
    sql.query<any[]>(`SELECT ${PARTNER_COLUMNS} FROM partners p WHERE p.id = $1`, [partnerId]),
    sql.query<any[]>('SELECT * FROM partner_venues WHERE partner_id = $1', [partnerId]),
    sql.query<any[]>(`
      SELECT id, partner_id, title, description, promo_code, status, updated_at,
             to_char(valid_from, 'YYYY-MM-DD') AS valid_from, to_char(valid_until, 'YYYY-MM-DD') AS valid_until
      FROM partner_offers WHERE partner_id = $1 ORDER BY created_at DESC
    `, [partnerId]),
    sql.query<any[]>(`
      SELECT id, template_key, subject, status, error, sent_at
      FROM partner_email_log WHERE partner_id = $1 ORDER BY sent_at DESC LIMIT 50
    `, [partnerId])
  ])
  if (!partnerRows[0]) return null
  return {
    partner: mapPartner(partnerRows[0]),
    venue: venueRows[0] ? mapVenue(venueRows[0]) : null,
    offers: offerRows.map(mapOffer),
    emails: logRows.map(mapLog)
  }
}

export async function createPartner (raw: Record<string, unknown>): Promise<PartnerActionResult<Partner>> {
  const admin = await requireAdmin()
  const parsed = validatePartnerInput(raw)
  if (!parsed.ok) return parsed
  const v = parsed.value
  try {
    const rows = await sql.query<any[]>(`
      INSERT INTO partners (venue_name, venue_type, contact_name, email, phone, city, website, notes, status, next_follow_up_on, created_by)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING id, venue_name, venue_type, contact_name, email, phone, city, website, notes, status,
                last_contacted_at, to_char(next_follow_up_on, 'YYYY-MM-DD') AS next_follow_up_on, created_at, updated_at
    `, [v.venueName, v.venueType, v.contactName, v.email, v.phone, v.city, v.website, v.notes, v.status, v.nextFollowUpOn, admin.id])
    return { ok: true, value: mapPartner(rows[0]) }
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: DUPLICATE_EMAIL }
    throw error
  }
}

export async function updatePartner (partnerId: string, raw: Record<string, unknown>): Promise<PartnerActionResult> {
  await requireAdmin()
  if (!UUID.test(String(partnerId))) return { ok: false, error: 'Partenaire introuvable.' }
  const parsed = validatePartnerInput(raw)
  if (!parsed.ok) return parsed
  const v = parsed.value
  try {
    const rows = await sql.query<any[]>(`
      UPDATE partners
      SET venue_name = $2, venue_type = $3, contact_name = $4, email = $5, phone = $6, city = $7,
          website = $8, notes = $9, status = $10, next_follow_up_on = $11, updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING id
    `, [partnerId, v.venueName, v.venueType, v.contactName, v.email, v.phone, v.city, v.website, v.notes, v.status, v.nextFollowUpOn])
    if (!rows[0]) return { ok: false, error: 'Partenaire introuvable.' }
    return { ok: true, value: undefined }
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: DUPLICATE_EMAIL }
    throw error
  }
}

export async function deletePartner (partnerId: string): Promise<PartnerActionResult> {
  await requireAdmin()
  if (!UUID.test(String(partnerId))) return { ok: false, error: 'Partenaire introuvable.' }
  const rows = await sql.query<any[]>('DELETE FROM partners WHERE id = $1 RETURNING id', [partnerId])
  return rows[0] ? { ok: true, value: undefined } : { ok: false, error: 'Partenaire introuvable.' }
}

export async function importPartners (input: string): Promise<PartnerActionResult<{ created: number; duplicates: number; errors: PartnerImportError[] }>> {
  const admin = await requireAdmin()
  const { rows, errors } = parsePartnerImport(String(input ?? '').slice(0, 200_000))
  if (rows.length === 0) {
    return errors.length
      ? { ok: true, value: { created: 0, duplicates: 0, errors } }
      : { ok: false, error: 'Collez au moins une ligne : nom ; email ; type ; ville.' }
  }
  const inserted = await sql.query<any[]>(`
    INSERT INTO partners (venue_name, email, venue_type, city, created_by)
    SELECT x.venue_name, x.email, x.venue_type, x.city, $5::uuid
    FROM unnest($1::text[], $2::text[], $3::text[], $4::text[]) AS x(venue_name, email, venue_type, city)
    ON CONFLICT ((lower(email))) WHERE email IS NOT NULL DO NOTHING
    RETURNING id
  `, [rows.map(r => r.venueName), rows.map(r => r.email), rows.map(r => r.venueType), rows.map(r => r.city), admin.id])
  return { ok: true, value: { created: inserted.length, duplicates: rows.length - inserted.length, errors } }
}

// ---------------------------------------------------------------------------
// Venue and offers

export async function upsertPartnerVenue (partnerId: string, raw: Record<string, unknown>): Promise<PartnerActionResult<PartnerVenue>> {
  await requireAdmin()
  if (!UUID.test(String(partnerId))) return { ok: false, error: 'Partenaire introuvable.' }
  const parsed = validateVenueInput(raw)
  if (!parsed.ok) return parsed
  const v = parsed.value
  const rows = await sql.query<any[]>(`
    INSERT INTO partner_venues (partner_id, description, address, opening_hours, ambiance, photo_urls, status)
    SELECT p.id, $2, $3, $4, $5, $6::text[], $7 FROM partners p WHERE p.id = $1
    ON CONFLICT (partner_id) DO UPDATE
    SET description = EXCLUDED.description, address = EXCLUDED.address, opening_hours = EXCLUDED.opening_hours,
        ambiance = EXCLUDED.ambiance, photo_urls = EXCLUDED.photo_urls, status = EXCLUDED.status,
        updated_at = CURRENT_TIMESTAMP
    RETURNING *
  `, [partnerId, v.description, v.address, v.openingHours, v.ambiance, v.photoUrls, v.status])
  if (!rows[0]) return { ok: false, error: 'Partenaire introuvable.' }
  return { ok: true, value: mapVenue(rows[0]) }
}

const OFFER_RETURNING = `RETURNING id, partner_id, title, description, promo_code, status, updated_at,
  to_char(valid_from, 'YYYY-MM-DD') AS valid_from, to_char(valid_until, 'YYYY-MM-DD') AS valid_until`

export async function createPartnerOffer (partnerId: string, raw: Record<string, unknown>): Promise<PartnerActionResult<PartnerOffer>> {
  await requireAdmin()
  if (!UUID.test(String(partnerId))) return { ok: false, error: 'Partenaire introuvable.' }
  const parsed = validateOfferInput(raw)
  if (!parsed.ok) return parsed
  const v = parsed.value
  const rows = await sql.query<any[]>(`
    INSERT INTO partner_offers (partner_id, title, description, promo_code, valid_from, valid_until, status)
    SELECT p.id, $2, $3, $4, $5::date, $6::date, $7 FROM partners p WHERE p.id = $1
    ${OFFER_RETURNING}
  `, [partnerId, v.title, v.description, v.promoCode, v.validFrom, v.validUntil, v.status])
  if (!rows[0]) return { ok: false, error: 'Partenaire introuvable.' }
  return { ok: true, value: mapOffer(rows[0]) }
}

export async function updatePartnerOffer (offerId: string, raw: Record<string, unknown>): Promise<PartnerActionResult<PartnerOffer>> {
  await requireAdmin()
  if (!UUID.test(String(offerId))) return { ok: false, error: 'Offre introuvable.' }
  const parsed = validateOfferInput(raw)
  if (!parsed.ok) return parsed
  const v = parsed.value
  const rows = await sql.query<any[]>(`
    UPDATE partner_offers
    SET title = $2, description = $3, promo_code = $4, valid_from = $5::date, valid_until = $6::date,
        status = $7, updated_at = CURRENT_TIMESTAMP
    WHERE id = $1
    ${OFFER_RETURNING}
  `, [offerId, v.title, v.description, v.promoCode, v.validFrom, v.validUntil, v.status])
  if (!rows[0]) return { ok: false, error: 'Offre introuvable.' }
  return { ok: true, value: mapOffer(rows[0]) }
}

export async function deletePartnerOffer (offerId: string): Promise<PartnerActionResult> {
  await requireAdmin()
  if (!UUID.test(String(offerId))) return { ok: false, error: 'Offre introuvable.' }
  const rows = await sql.query<any[]>('DELETE FROM partner_offers WHERE id = $1 RETURNING id', [offerId])
  return rows[0] ? { ok: true, value: undefined } : { ok: false, error: 'Offre introuvable.' }
}

// ---------------------------------------------------------------------------
// Email templates

async function loadTemplates (): Promise<PartnerEmailTemplate[]> {
  const rows = await sql.query<any[]>('SELECT key, name, subject, body, updated_at FROM partner_email_templates ORDER BY name')
  if (rows.length > 0) return rows.map(mapTemplate)
  // First use: seed the default French templates.
  const defaults = DEFAULT_PARTNER_TEMPLATES
  await sql.query(`
    INSERT INTO partner_email_templates (key, name, subject, body)
    SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[])
    ON CONFLICT (key) DO NOTHING
  `, [defaults.map(t => t.key), defaults.map(t => t.name), defaults.map(t => t.subject), defaults.map(t => t.body)])
  return defaults.map(t => ({ ...t, updatedAt: null }))
}

export async function listPartnerTemplates (): Promise<PartnerEmailTemplate[]> {
  await requireAdmin()
  return loadTemplates()
}

export async function updatePartnerTemplate (key: string, raw: Record<string, unknown>): Promise<PartnerActionResult<PartnerEmailTemplate>> {
  await requireAdmin()
  if (!TEMPLATE_KEY.test(String(key))) return { ok: false, error: 'Modèle introuvable.' }
  const parsed = validateTemplateInput(raw)
  if (!parsed.ok) return parsed
  await loadTemplates()
  const rows = await sql.query<any[]>(`
    UPDATE partner_email_templates
    SET name = $2, subject = $3, body = $4, updated_at = CURRENT_TIMESTAMP
    WHERE key = $1
    RETURNING key, name, subject, body, updated_at
  `, [key, parsed.value.name, parsed.value.subject, parsed.value.body])
  if (!rows[0]) return { ok: false, error: 'Modèle introuvable.' }
  return { ok: true, value: mapTemplate(rows[0]) }
}

// ---------------------------------------------------------------------------
// Sending

async function sentToday (): Promise<number> {
  // Midnight in Paris, whatever the server time zone.
  const rows = await sql.query<any[]>(`
    SELECT COUNT(*)::int AS count
    FROM partner_email_log
    WHERE status = 'sent'
      AND sent_at >= (date_trunc('day', CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Paris') AT TIME ZONE 'Europe/Paris')
  `)
  return Number(rows[0]?.count || 0)
}

export async function getPartnerMailStatus (): Promise<PartnerMailStatus> {
  await requireAdmin()
  const count = await sentToday()
  return {
    configured: isPartnerMailerConfigured(),
    sentToday: count,
    dailyCap: PARTNER_DAILY_EMAIL_CAP,
    remainingToday: Math.max(0, PARTNER_DAILY_EMAIL_CAP - count)
  }
}

async function logEmail (partnerId: string, templateKey: string, subject: string | null, status: 'sent' | 'failed' | 'skipped', error: string | null, adminId: string) {
  await sql.query(`
    INSERT INTO partner_email_log (partner_id, template_key, subject, status, error, sent_by)
    VALUES ($1, $2, $3, $4, $5, $6)
  `, [partnerId, templateKey, subject, status, error, adminId])
}

async function sendToPartners (partnerIds: string[], templateKey: string, adminId: string): Promise<PartnerSendOutcome> {
  const outcome: PartnerSendOutcome = { sent: 0, failed: 0, skipped: 0, details: [] }
  if (!isPartnerMailerConfigured()) return { ...outcome, reason: 'smtp_unconfigured' }
  const template = (await loadTemplates()).find(t => t.key === templateKey)
  if (!template) return { ...outcome, reason: 'unknown_template' }

  let remaining = PARTNER_DAILY_EMAIL_CAP - await sentToday()
  if (remaining <= 0) return { ...outcome, reason: 'daily_cap' }

  const rows = await sql.query<any[]>(`SELECT ${PARTNER_COLUMNS} FROM partners p WHERE p.id = ANY($1::uuid[])`, [partnerIds])
  const partners = rows.map(mapPartner)
  const transport: PartnerTransport | null = createPartnerTransport()

  for (const partner of partners) {
    const skip = async (reason: string) => {
      await logEmail(partner.id, template.key, null, 'skipped', reason, adminId)
      outcome.skipped += 1
      outcome.details.push({ partnerId: partner.id, venueName: partner.venueName, status: 'skipped', reason })
    }
    if (!partner.email) { await skip('no_email'); continue }
    if (partner.optedOut) { await skip('opted_out'); continue }
    if (remaining <= 0) { await skip('daily_cap'); continue }

    const values = partnerTemplateValues(partner, optOutUrl(partner.email))
    const subject = renderPartnerTemplate(template.subject, values).replace(/\s+/g, ' ').trim()
    const body = renderPartnerTemplate(template.body, values)
    const result = await sendPartnerMail({ to: partner.email, subject, body }, transport)

    if (result.sent) {
      remaining -= 1
      outcome.sent += 1
      await logEmail(partner.id, template.key, subject, 'sent', null, adminId)
      await sql.query(`
        UPDATE partners
        SET last_contacted_at = CURRENT_TIMESTAMP,
            status = CASE WHEN status = 'to_contact' THEN 'contacted' ELSE status END,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
      `, [partner.id])
      outcome.details.push({ partnerId: partner.id, venueName: partner.venueName, status: 'sent' })
    } else if (result.reason === 'smtp_unconfigured') {
      return { ...outcome, reason: 'smtp_unconfigured' }
    } else {
      outcome.failed += 1
      await logEmail(partner.id, template.key, subject, 'failed', result.error ?? 'send_failed', adminId)
      outcome.details.push({ partnerId: partner.id, venueName: partner.venueName, status: 'failed', reason: result.error })
    }
  }
  return outcome
}

export async function sendPartnerEmail (partnerId: string, templateKey: string): Promise<PartnerActionResult<PartnerSendOutcome>> {
  const admin = await requireAdmin()
  if (!UUID.test(String(partnerId))) return { ok: false, error: 'Partenaire introuvable.' }
  if (!TEMPLATE_KEY.test(String(templateKey))) return { ok: false, error: 'Modèle introuvable.' }
  const outcome = await sendToPartners([partnerId], templateKey, admin.id)
  if (outcome.details.length === 0 && !outcome.reason) return { ok: false, error: 'Partenaire introuvable.' }
  return { ok: true, value: outcome }
}

export async function sendPartnerEmailToSelection (partnerIds: string[], templateKey: string): Promise<PartnerActionResult<PartnerSendOutcome>> {
  const admin = await requireAdmin()
  const ids = Array.from(new Set((Array.isArray(partnerIds) ? partnerIds : []).map(String))).filter(id => UUID.test(id))
  if (ids.length === 0) return { ok: false, error: 'Sélectionnez au moins un partenaire.' }
  if (ids.length > PARTNER_BULK_MAX_RECIPIENTS) {
    return { ok: false, error: `${PARTNER_BULK_MAX_RECIPIENTS} destinataires au plus par envoi.` }
  }
  if (!TEMPLATE_KEY.test(String(templateKey))) return { ok: false, error: 'Modèle introuvable.' }
  return { ok: true, value: await sendToPartners(ids, templateKey, admin.id) }
}
