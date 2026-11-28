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
  PARTNER_CONTACT_CHANNELS,
  PARTNER_DAILY_EMAIL_CAP,
  PARTNER_POSSIBLE_OFFERS,
  PARTNER_SCOPES,
  PARTNER_EMAIL_STATUSES,
  PARTNER_OFFER_STATUSES,
  PARTNER_STATUSES,
  PARTNER_VENUE_STATUSES,
  PARTNER_VENUE_TYPES,
  parsePartnerImport,
  partnerTemplateValues,
  planPartnerImport,
  PARTNER_IMPORT_MESH_FIELDS,
  renderPartnerTemplate,
  validateInteractionInput,
  validateOfferInput,
  validatePartnerInput,
  validateShowcaseInput,
  validateTemplateInput,
  validateVenueInput,
  type Partner,
  type PartnerEmailLogEntry,
  type PartnerEmailTemplate,
  type PartnerImportError,
  type PartnerImportLine,
  type PartnerImportPlan,
  type PartnerImportTotals,
  type PartnerInput,
  type PartnerInteraction,
  type PartnerOffer,
  type PartnerPossibleOffer,
  type PartnerShowcaseSettings,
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
  interactions: PartnerInteraction[]
  /** « Vitrine membres »: what the member pages use, edited apart from the prospecting file. */
  showcase: PartnerShowcaseSettings
}

export type PartnerOverview = {
  total: number
  counts: Record<PartnerStatus, number>
  due: number
  owners: string[]
  categories: string[]
  arrondissements: number[]
}

export type PartnerListFilters = {
  status?: string
  type?: string
  category?: string
  arrondissement?: string | number
  owner?: string
  due?: boolean | string
  search?: string
}

export type PartnerImportReport = {
  fatal: string | null
  ignoredColumns: string[]
  lines: PartnerImportLine[]
  totals: PartnerImportTotals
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
  EXISTS (SELECT 1 FROM partner_email_optouts o WHERE o.email = lower(p.email)) AS opted_out,
  p.category, p.subcategory, p.brand_group, p.site_label, p.address, p.postal_code, p.arrondissement, p.district,
  p.contact_form_url, p.contact_role, p.source_url, p.source_level, to_char(p.verified_on, 'YYYY-MM-DD') AS verified_on,
  p.scope, p.priority, p.possible_offers, p.source_note, p.import_key,
  p.owner, p.last_contact_channel, p.next_action, to_char(p.meeting_on, 'YYYY-MM-DD') AS meeting_on, p.meeting_report,
  p.loss_reason, p.contact_opposed, to_char(p.agreement_on, 'YYYY-MM-DD') AS agreement_on, p.agreement_formula,
  p.partner_referent, to_char(p.review_on, 'YYYY-MM-DD') AS review_on
`

const iso = (value: unknown) => value ? new Date(value as string).toISOString() : null
const str = (value: unknown) => value === null || value === undefined ? null : String(value)
const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? value as T : fallback
const oneOrNull = <T extends string>(value: unknown, allowed: readonly T[]): T | null =>
  allowed.includes(value as T) ? value as T : null
const num = (value: unknown) => value === null || value === undefined || value === '' || Number.isNaN(Number(value)) ? null : Number(value)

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
    optedOut: Boolean(row.opted_out),
    category: str(row.category),
    subcategory: str(row.subcategory),
    brandGroup: str(row.brand_group),
    siteLabel: str(row.site_label),
    address: str(row.address),
    postalCode: str(row.postal_code),
    arrondissement: num(row.arrondissement),
    district: str(row.district),
    contactFormUrl: str(row.contact_form_url),
    contactRole: str(row.contact_role),
    sourceUrl: str(row.source_url),
    sourceLevel: str(row.source_level),
    verifiedOn: str(row.verified_on),
    scope: oneOrNull(row.scope, PARTNER_SCOPES),
    priority: num(row.priority),
    possibleOffers: Array.isArray(row.possible_offers)
      ? row.possible_offers.filter((value: unknown) => PARTNER_POSSIBLE_OFFERS.includes(value as PartnerPossibleOffer))
      : [],
    sourceNote: str(row.source_note),
    importKey: str(row.import_key),
    owner: str(row.owner),
    lastContactChannel: oneOrNull(row.last_contact_channel, PARTNER_CONTACT_CHANNELS),
    nextAction: str(row.next_action),
    meetingOn: str(row.meeting_on),
    meetingReport: str(row.meeting_report),
    lossReason: str(row.loss_reason),
    contactOpposed: Boolean(row.contact_opposed),
    agreementOn: str(row.agreement_on),
    agreementFormula: str(row.agreement_formula),
    partnerReferent: str(row.partner_referent),
    reviewOn: str(row.review_on)
  }
}

function mapInteraction (row: any): PartnerInteraction {
  return {
    id: String(row.id),
    partnerId: String(row.partner_id),
    occurredAt: iso(row.occurred_at),
    channel: oneOf(row.channel, PARTNER_CONTACT_CHANNELS, 'other'),
    summary: String(row.summary ?? ''),
    createdAt: iso(row.created_at)
  }
}

/** Columns written from the admin form, with their SQL cast. */
function partnerWriteColumns (v: PartnerInput): Array<[string, unknown, string]> {
  return [
    ['venue_name', v.venueName, ''],
    ['venue_type', v.venueType, ''],
    ['contact_name', v.contactName, ''],
    ['email', v.email, ''],
    ['phone', v.phone, ''],
    ['city', v.city, ''],
    ['website', v.website, ''],
    ['notes', v.notes, ''],
    ['status', v.status, ''],
    ['next_follow_up_on', v.nextFollowUpOn, '::date'],
    ['category', v.category, ''],
    ['subcategory', v.subcategory, ''],
    ['brand_group', v.brandGroup, ''],
    ['site_label', v.siteLabel, ''],
    ['address', v.address, ''],
    ['postal_code', v.postalCode, ''],
    ['arrondissement', v.arrondissement, '::smallint'],
    ['district', v.district, ''],
    ['contact_form_url', v.contactFormUrl, ''],
    ['contact_role', v.contactRole, ''],
    ['source_url', v.sourceUrl, ''],
    ['source_level', v.sourceLevel, ''],
    ['verified_on', v.verifiedOn, '::date'],
    ['scope', v.scope, ''],
    ['priority', v.priority, '::smallint'],
    ['possible_offers', v.possibleOffers, '::text[]'],
    ['owner', v.owner, ''],
    ['next_action', v.nextAction, ''],
    ['meeting_on', v.meetingOn, '::date'],
    ['meeting_report', v.meetingReport, ''],
    ['loss_reason', v.lossReason, ''],
    ['contact_opposed', v.contactOpposed, '::boolean'],
    ['agreement_on', v.agreementOn, '::date'],
    ['agreement_formula', v.agreementFormula, ''],
    ['partner_referent', v.partnerReferent, ''],
    ['review_on', v.reviewOn, '::date']
  ]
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

/** Today's date in Paris, for « relances dues ». */
const PARIS_TODAY = "(CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Paris')::date"

export async function listPartners (input: PartnerListFilters = {}): Promise<Partner[]> {
  await requireAdmin()
  const status = PARTNER_STATUSES.includes(input.status as PartnerStatus) ? input.status : null
  const type = PARTNER_VENUE_TYPES.includes(input.type as PartnerVenueType) ? input.type : null
  const search = String(input.search ?? '').trim().slice(0, 120)
  const pattern = search ? `%${search.replace(/[\\%_]/g, char => `\\${char}`)}%` : null
  const category = String(input.category ?? '').trim().slice(0, 160) || null
  const arrondissementValue = Number(input.arrondissement)
  const arrondissement = Number.isInteger(arrondissementValue) && arrondissementValue >= 1 && arrondissementValue <= 20 ? arrondissementValue : null
  const owner = String(input.owner ?? '').trim().slice(0, 120) || null
  const due = input.due === true || input.due === 'true' || input.due === 'on' || input.due === '1'
  const rows = await sql.query<any[]>(`
    SELECT ${PARTNER_COLUMNS}
    FROM partners p
    WHERE ($1::text IS NULL OR p.status = $1)
      AND ($2::text IS NULL OR p.venue_type = $2)
      AND ($3::text IS NULL OR p.venue_name ILIKE $3 OR p.email ILIKE $3 OR p.city ILIKE $3 OR p.contact_name ILIKE $3
           OR p.category ILIKE $3 OR p.address ILIKE $3 OR p.district ILIKE $3 OR p.owner ILIKE $3 OR p.brand_group ILIKE $3)
      AND ($4::text IS NULL OR p.category = $4)
      AND ($5::smallint IS NULL OR p.arrondissement = $5)
      AND ($6::text IS NULL OR p.owner = $6)
      AND (NOT $7::boolean OR p.next_follow_up_on <= ${PARIS_TODAY})
    ORDER BY p.next_follow_up_on ASC NULLS LAST, p.priority ASC NULLS LAST, p.updated_at DESC
    LIMIT 500
  `, [status, type, pattern, category, arrondissement, owner, due])
  return rows.map(mapPartner)
}

export async function getPartnerOverview (): Promise<PartnerOverview> {
  await requireAdmin()
  const [statusRows, dueRows, ownerRows, categoryRows, arrondissementRows] = await Promise.all([
    sql.query<any[]>('SELECT status, COUNT(*)::int AS count FROM partners GROUP BY status'),
    sql.query<any[]>(`SELECT COUNT(*)::int AS count FROM partners WHERE next_follow_up_on <= ${PARIS_TODAY}`),
    sql.query<any[]>('SELECT DISTINCT owner FROM partners WHERE owner IS NOT NULL ORDER BY owner'),
    sql.query<any[]>('SELECT DISTINCT category FROM partners WHERE category IS NOT NULL ORDER BY category'),
    sql.query<any[]>('SELECT DISTINCT arrondissement FROM partners WHERE arrondissement IS NOT NULL ORDER BY arrondissement')
  ])
  const counts = Object.fromEntries(PARTNER_STATUSES.map(status => [status, 0])) as Record<PartnerStatus, number>
  let total = 0
  for (const row of statusRows) {
    const count = Number(row.count || 0)
    total += count
    if (PARTNER_STATUSES.includes(row.status)) counts[row.status as PartnerStatus] = count
  }
  return {
    total,
    counts,
    due: Number(dueRows[0]?.count || 0),
    owners: ownerRows.map(row => String(row.owner)),
    categories: categoryRows.map(row => String(row.category)),
    arrondissements: arrondissementRows.map(row => Number(row.arrondissement))
  }
}

export async function getPartnerDetail (partnerId: string): Promise<PartnerDetail | null> {
  await requireAdmin()
  if (!UUID.test(String(partnerId))) return null
  const [partnerRows, venueRows, offerRows, logRows, interactionRows] = await Promise.all([
    sql.query<any[]>(`SELECT ${PARTNER_COLUMNS}, ${SHOWCASE_PARTNER_COLUMNS} FROM partners p WHERE p.id = $1`, [partnerId]),
    sql.query<any[]>('SELECT * FROM partner_venues WHERE partner_id = $1', [partnerId]),
    sql.query<any[]>(`
      SELECT id, partner_id, title, description, promo_code, status, updated_at,
             to_char(valid_from, 'YYYY-MM-DD') AS valid_from, to_char(valid_until, 'YYYY-MM-DD') AS valid_until
      FROM partner_offers WHERE partner_id = $1 ORDER BY created_at DESC
    `, [partnerId]),
    sql.query<any[]>(`
      SELECT id, template_key, subject, status, error, sent_at
      FROM partner_email_log WHERE partner_id = $1 ORDER BY sent_at DESC LIMIT 50
    `, [partnerId]),
    sql.query<any[]>(`
      SELECT id, partner_id, occurred_at, channel, summary, created_at
      FROM partner_interactions WHERE partner_id = $1 ORDER BY occurred_at DESC, created_at DESC LIMIT 200
    `, [partnerId])
  ])
  if (!partnerRows[0]) return null
  return {
    partner: mapPartner(partnerRows[0]),
    venue: venueRows[0] ? mapVenue(venueRows[0]) : null,
    offers: offerRows.map(mapOffer),
    emails: logRows.map(mapLog),
    interactions: interactionRows.map(mapInteraction),
    showcase: mapShowcase(partnerRows[0], venueRows[0])
  }
}

export async function createPartner (raw: Record<string, unknown>): Promise<PartnerActionResult<Partner>> {
  const admin = await requireAdmin()
  const parsed = validatePartnerInput(raw)
  if (!parsed.ok) return parsed
  const columns = partnerWriteColumns(parsed.value)
  const names = [...columns.map(([name]) => name), 'created_by']
  const params = [...columns.map(([, value]) => value), admin.id]
  const placeholders = [...columns.map(([, , cast], index) => `$${index + 1}${cast}`), `$${columns.length + 1}`]
  try {
    const rows = await sql.query<any[]>(`
      INSERT INTO partners AS p (${names.join(', ')})
      VALUES (${placeholders.join(', ')})
      RETURNING ${PARTNER_COLUMNS}
    `, params)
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
  const columns = partnerWriteColumns(parsed.value)
  const assignments = columns.map(([name, , cast], index) => `${name} = $${index + 2}${cast}`)
  try {
    const rows = await sql.query<any[]>(`
      UPDATE partners
      SET ${assignments.join(', ')}, updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING id
    `, [partnerId, ...columns.map(([, value]) => value)])
    if (!rows[0]) return { ok: false, error: 'Partenaire introuvable.' }
    return { ok: true, value: undefined }
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: DUPLICATE_EMAIL }
    throw error
  }
}

/** « Opposition au contact »: a quick switch outside the full form. */
export async function setPartnerContactOpposed (partnerId: string, opposed: boolean): Promise<PartnerActionResult> {
  await requireAdmin()
  if (!UUID.test(String(partnerId))) return { ok: false, error: 'Partenaire introuvable.' }
  const rows = await sql.query<any[]>(`
    UPDATE partners SET contact_opposed = $2::boolean, updated_at = CURRENT_TIMESTAMP
    WHERE id = $1 RETURNING id
  `, [partnerId, opposed === true])
  return rows[0] ? { ok: true, value: undefined } : { ok: false, error: 'Partenaire introuvable.' }
}

// ---------------------------------------------------------------------------
// Interactions

export async function addPartnerInteraction (partnerId: string, raw: Record<string, unknown>): Promise<PartnerActionResult<PartnerInteraction>> {
  const admin = await requireAdmin()
  if (!UUID.test(String(partnerId))) return { ok: false, error: 'Partenaire introuvable.' }
  const parsed = validateInteractionInput(raw)
  if (!parsed.ok) return parsed
  const v = parsed.value
  // A datetime-local value is a Paris wall-clock time.
  const rows = await sql.query<any[]>(`
    INSERT INTO partner_interactions (partner_id, occurred_at, channel, summary, created_by)
    SELECT p.id, COALESCE(($2::timestamp AT TIME ZONE 'Europe/Paris'), CURRENT_TIMESTAMP), $3, $4, $5
    FROM partners p WHERE p.id = $1
    RETURNING id, partner_id, occurred_at, channel, summary, created_at
  `, [partnerId, v.occurredAt, v.channel, v.summary, admin.id])
  if (!rows[0]) return { ok: false, error: 'Partenaire introuvable.' }
  const interaction = mapInteraction(rows[0])
  // The last contact moves forward only: logging an older exchange keeps a later one.
  await sql.query(`
    UPDATE partners
    SET last_contacted_at = $2::timestamptz, last_contact_channel = $3, updated_at = CURRENT_TIMESTAMP
    WHERE id = $1 AND (last_contacted_at IS NULL OR last_contacted_at <= $2::timestamptz)
  `, [partnerId, rows[0].occurred_at, interaction.channel])
  return { ok: true, value: interaction }
}

export async function deletePartnerInteraction (interactionId: string): Promise<PartnerActionResult> {
  await requireAdmin()
  if (!UUID.test(String(interactionId))) return { ok: false, error: 'Échange introuvable.' }
  const rows = await sql.query<any[]>('DELETE FROM partner_interactions WHERE id = $1 RETURNING id', [interactionId])
  return rows[0] ? { ok: true, value: undefined } : { ok: false, error: 'Échange introuvable.' }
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

async function loadImportPlan (csvText: unknown): Promise<PartnerImportPlan> {
  const input = String(csvText ?? '').slice(0, 500_000)
  const rows = await sql.query<any[]>(`SELECT ${PARTNER_COLUMNS} FROM partners p`)
  return planPartnerImport(input, rows.map(mapPartner))
}

const report = (plan: PartnerImportPlan): PartnerImportReport =>
  ({ fatal: plan.fatal, ignoredColumns: plan.ignoredColumns, lines: plan.lines, totals: plan.totals })

/** Reads the prospect file and says, line by line, what an import would do. Writes nothing. */
export async function previewPartnerImport (csvText: string): Promise<PartnerActionResult<PartnerImportReport>> {
  await requireAdmin()
  if (!String(csvText ?? '').trim()) return { ok: false, error: 'Choisissez un fichier ou collez son contenu.' }
  return { ok: true, value: report(await loadImportPlan(csvText)) }
}

/**
 * Creates the new records and refreshes the mesh fields of known ones. It
 * never touches the prospecting fields, sends nothing and schedules nothing;
 * ambiguous lines are left for review. Running it twice changes nothing.
 */
export async function applyPartnerImport (csvText: string): Promise<PartnerActionResult<PartnerImportReport>> {
  const admin = await requireAdmin()
  if (!String(csvText ?? '').trim()) return { ok: false, error: 'Choisissez un fichier ou collez son contenu.' }
  const plan = await loadImportPlan(csvText)
  if (plan.fatal) return { ok: true, value: report(plan) }
  const lines = new Map(plan.lines.map(line => [line.line, { ...line }]))
  const fail = (lineNumber: number, reason: string) => {
    const line = lines.get(lineNumber)
    if (line) { line.outcome = 'error'; line.reason = reason; delete line.changes }
  }

  for (const { line, row, status } of plan.inserts) {
    try {
      const inserted = await sql.query<any[]>(`
        INSERT INTO partners (
          venue_name, venue_type, category, brand_group, site_label, address, postal_code, arrondissement, city,
          phone, email, contact_role, scope, source_level, verified_on, source_url, source_note, import_key,
          status, created_by
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8::smallint, $9, $10, $11, $12, $13, $14, $15::date, $16, $17, $18, $19, $20)
        ON CONFLICT (import_key) WHERE import_key IS NOT NULL DO NOTHING
        RETURNING id
      `, [
        row.venueName, row.venueType, row.category, row.brandGroup, row.siteLabel, row.address, row.postalCode,
        row.arrondissement, row.arrondissement ? 'Paris' : null, row.phone, row.email, row.contactRole, row.scope,
        row.sourceLevel, row.verifiedOn, row.sourceUrl, row.sourceNote, row.importKey, status, admin.id
      ])
      const entry = lines.get(line)
      if (!inserted[0]) { if (entry) { entry.outcome = 'unchanged'; entry.reason = 'Créée entre-temps par un autre import.' } } else if (entry) entry.partnerId = String(inserted[0].id)
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      fail(line, 'Un partenaire utilise déjà cette adresse e-mail.')
    }
  }

  for (const { line, partnerId, row, fields } of plan.updates) {
    const columns = PARTNER_IMPORT_MESH_FIELDS.filter(([field]) => fields.includes(field))
    const casts: Record<string, string> = { arrondissement: '::smallint', verified_on: '::date' }
    const assignments = columns.map(([, column], index) => `${column} = $${index + 2}${casts[column] ?? ''}`)
    try {
      await sql.query(`
        UPDATE partners
        SET ${assignments.join(', ')}, updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
      `, [partnerId, ...columns.map(([field]) => row[field])])
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      fail(line, 'Un autre partenaire utilise déjà cet e-mail ou cette clé d’import.')
    }
  }

  const finalLines = Array.from(lines.values()).sort((a, b) => a.line - b.line)
  const totals = { new: 0, update: 0, unchanged: 0, duplicate_in_file: 0, ambiguous: 0, error: 0, lines: finalLines.length }
  for (const line of finalLines) totals[line.outcome] += 1
  return { ok: true, value: { fatal: null, ignoredColumns: plan.ignoredColumns, lines: finalLines, totals } }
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

// ---------------------------------------------------------------------------
// « Vitrine membres »: featured flag, rank, public slug, headline, cover photo.
// Written apart from the prospecting file so it never touches status, owner or
// any prospecting column; the venue's own « published » status stays the gate.

const SHOWCASE_PARTNER_COLUMNS = 'p.featured, p.featured_rank, p.public_slug'
const DUPLICATE_SLUG = 'Cette adresse publique est déjà utilisée par un autre partenaire.'

function mapShowcase (partnerRow: any, venueRow: any): PartnerShowcaseSettings {
  return {
    featured: partnerRow?.featured === true,
    featuredRank: num(partnerRow?.featured_rank),
    publicSlug: str(partnerRow?.public_slug),
    headline: str(venueRow?.headline),
    coverPhotoUrl: str(venueRow?.cover_photo_url)
  }
}

export async function updatePartnerShowcase (partnerId: string, raw: Record<string, unknown>): Promise<PartnerActionResult<PartnerShowcaseSettings>> {
  await requireAdmin()
  if (!UUID.test(String(partnerId))) return { ok: false, error: 'Partenaire introuvable.' }
  const parsed = validateShowcaseInput(raw)
  if (!parsed.ok) return parsed
  const v = parsed.value
  let partnerRows: any[]
  try {
    partnerRows = await sql.query<any[]>(`
      UPDATE partners
      SET featured = $2, featured_rank = $3, public_slug = $4, updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING featured, featured_rank, public_slug
    `, [partnerId, v.featured, v.featuredRank, v.publicSlug])
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: DUPLICATE_SLUG }
    throw error
  }
  if (!partnerRows[0]) return { ok: false, error: 'Partenaire introuvable.' }
  // The venue row is created as a draft when missing; its status is never changed here.
  const venueRows = await sql.query<any[]>(`
    INSERT INTO partner_venues (partner_id, headline, cover_photo_url)
    VALUES ($1, $2, $3)
    ON CONFLICT (partner_id) DO UPDATE
    SET headline = EXCLUDED.headline, cover_photo_url = EXCLUDED.cover_photo_url, updated_at = CURRENT_TIMESTAMP
    RETURNING headline, cover_photo_url
  `, [partnerId, v.headline, v.coverPhotoUrl])
  return { ok: true, value: mapShowcase(partnerRows[0], venueRows[0]) }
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
    if (partner.contactOpposed) { await skip('contact_opposed'); continue }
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
            last_contact_channel = 'email',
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
