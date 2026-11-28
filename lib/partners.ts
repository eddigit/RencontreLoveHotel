// Partner venue recruiting (admin « Partenaires » tab): shared types,
// validation, import parsing and email templates. Pure module: it is used by
// the server actions and by the admin client components alike.

export const PARTNER_VENUE_TYPES = ['restaurant', 'love_room', 'club', 'bar', 'spa', 'other'] as const
export type PartnerVenueType = typeof PARTNER_VENUE_TYPES[number]

export const PARTNER_STATUSES = ['to_contact', 'contacted', 'in_discussion', 'partner', 'declined'] as const
export type PartnerStatus = typeof PARTNER_STATUSES[number]

export const PARTNER_AMBIANCES = ['duo', 'group', 'both'] as const
export type PartnerAmbiance = typeof PARTNER_AMBIANCES[number]

export const PARTNER_VENUE_STATUSES = ['draft', 'published'] as const
export type PartnerVenueStatus = typeof PARTNER_VENUE_STATUSES[number]

export const PARTNER_OFFER_STATUSES = ['draft', 'active', 'ended'] as const
export type PartnerOfferStatus = typeof PARTNER_OFFER_STATUSES[number]

export const PARTNER_EMAIL_STATUSES = ['sent', 'failed', 'skipped'] as const
export type PartnerEmailStatus = typeof PARTNER_EMAIL_STATUSES[number]

export const VENUE_TYPE_LABELS: Record<PartnerVenueType, string> = {
  restaurant: 'Restaurant',
  love_room: 'Love Room',
  club: 'Club',
  bar: 'Bar',
  spa: 'Spa',
  other: 'Autre lieu'
}

export const PARTNER_STATUS_LABELS: Record<PartnerStatus, string> = {
  to_contact: 'À contacter',
  contacted: 'Contacté',
  in_discussion: 'En discussion',
  partner: 'Partenaire',
  declined: 'Refus'
}

export const AMBIANCE_LABELS: Record<PartnerAmbiance, string> = {
  duo: 'À deux',
  group: 'À plusieurs',
  both: 'À deux ou à plusieurs'
}

export const VENUE_STATUS_LABELS: Record<PartnerVenueStatus, string> = {
  draft: 'Brouillon',
  published: 'Publié'
}

export const OFFER_STATUS_LABELS: Record<PartnerOfferStatus, string> = {
  draft: 'Brouillon',
  active: 'Active',
  ended: 'Terminée'
}

export const EMAIL_STATUS_LABELS: Record<PartnerEmailStatus, string> = {
  sent: 'Envoyé',
  failed: 'Échec',
  skipped: 'Non envoyé'
}

export const EMAIL_SKIP_LABELS: Record<string, string> = {
  opted_out: 'adresse désinscrite',
  no_email: 'aucune adresse',
  daily_cap: 'plafond quotidien atteint'
}

/** Gmail-friendly limits: at most 50 sent emails per day, 50 recipients per click. */
export const PARTNER_DAILY_EMAIL_CAP = 50
export const PARTNER_BULK_MAX_RECIPIENTS = 50
export const PARTNER_IMPORT_MAX_LINES = 500

export const PARTNER_EMAIL_SIGNATURE = "L'équipe Joug Rencontre — jougworld@gmail.com"
export const PARTNER_PUBLIC_BASE_URL = 'https://rencontrelovehotel.com'
export const PARTNER_OPTOUT_PATH = '/partenaires/ne-plus-contacter'

export type Partner = {
  id: string
  venueName: string
  venueType: PartnerVenueType
  contactName: string | null
  email: string | null
  phone: string | null
  city: string | null
  website: string | null
  notes: string | null
  status: PartnerStatus
  lastContactedAt: string | null
  nextFollowUpOn: string | null
  createdAt: string | null
  updatedAt: string | null
  optedOut: boolean
}

export type PartnerInput = {
  venueName: string
  venueType: PartnerVenueType
  contactName: string | null
  email: string | null
  phone: string | null
  city: string | null
  website: string | null
  notes: string | null
  status: PartnerStatus
  nextFollowUpOn: string | null
}

export type PartnerVenue = {
  id: string
  partnerId: string
  description: string | null
  address: string | null
  openingHours: string | null
  ambiance: PartnerAmbiance
  photoUrls: string[]
  status: PartnerVenueStatus
  updatedAt: string | null
}

export type PartnerVenueInput = {
  description: string | null
  address: string | null
  openingHours: string | null
  ambiance: PartnerAmbiance
  photoUrls: string[]
  status: PartnerVenueStatus
}

export type PartnerOffer = {
  id: string
  partnerId: string
  title: string
  description: string | null
  promoCode: string | null
  validFrom: string | null
  validUntil: string | null
  status: PartnerOfferStatus
  updatedAt: string | null
}

export type PartnerOfferInput = {
  title: string
  description: string | null
  promoCode: string | null
  validFrom: string | null
  validUntil: string | null
  status: PartnerOfferStatus
}

export type PartnerEmailTemplate = {
  key: string
  name: string
  subject: string
  body: string
  updatedAt: string | null
}

export type PartnerEmailLogEntry = {
  id: string
  templateKey: string | null
  subject: string | null
  status: PartnerEmailStatus
  error: string | null
  sentAt: string | null
}

export type Validation<T> = { ok: true; value: T } | { ok: false; error: string }

const EMAIL_PATTERN = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function text (value: unknown, max: number): string | null {
  if (value === null || value === undefined) return null
  const cleaned = String(value).replace(/\r\n/g, '\n').trim()
  if (!cleaned) return null
  return cleaned.slice(0, max)
}

function oneLine (value: unknown, max: number): string | null {
  const cleaned = text(value, max * 2)
  return cleaned ? cleaned.replace(/\s+/g, ' ').slice(0, max) : null
}

function pick<T extends string> (value: unknown, allowed: readonly T[], fallback: T): T | null {
  if (value === null || value === undefined || value === '') return fallback
  return allowed.includes(value as T) ? value as T : null
}

export function normalizeEmail (value: unknown): string | null {
  const cleaned = oneLine(value, 254)
  return cleaned ? cleaned.toLowerCase() : null
}

export function isValidEmail (value: string): boolean {
  return value.length <= 254 && EMAIL_PATTERN.test(value)
}

/** A calendar date as YYYY-MM-DD, checked for existence (no 2026-02-31). */
export function normalizeDate (value: unknown): string | null | undefined {
  const cleaned = oneLine(value, 10)
  if (!cleaned) return null
  if (!DATE_PATTERN.test(cleaned)) return undefined
  const date = new Date(`${cleaned}T00:00:00Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== cleaned) return undefined
  return cleaned
}

function normalizeUrl (value: unknown): string | null | undefined {
  const cleaned = oneLine(value, 500)
  if (!cleaned) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(cleaned) ? cleaned : `https://${cleaned}`
  try {
    const url = new URL(withScheme)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined
    if (!url.hostname.includes('.')) return undefined
    return url.toString()
  } catch {
    return undefined
  }
}

export function validatePartnerInput (raw: Record<string, unknown>): Validation<PartnerInput> {
  const venueName = oneLine(raw.venueName, 160)
  if (!venueName) return { ok: false, error: 'Le nom du lieu est obligatoire.' }
  const venueType = pick(raw.venueType, PARTNER_VENUE_TYPES, 'other')
  if (!venueType) return { ok: false, error: 'Type de lieu inconnu.' }
  const status = pick(raw.status, PARTNER_STATUSES, 'to_contact')
  if (!status) return { ok: false, error: 'Statut inconnu.' }
  const email = normalizeEmail(raw.email)
  if (email && !isValidEmail(email)) return { ok: false, error: 'Adresse email invalide.' }
  const website = normalizeUrl(raw.website)
  if (website === undefined) return { ok: false, error: 'Adresse du site invalide.' }
  const nextFollowUpOn = normalizeDate(raw.nextFollowUpOn)
  if (nextFollowUpOn === undefined) return { ok: false, error: 'Date de relance invalide.' }
  const phone = oneLine(raw.phone, 40)
  if (phone && !/^[0-9+().\s-]{4,40}$/.test(phone)) return { ok: false, error: 'Numéro de téléphone invalide.' }
  return {
    ok: true,
    value: {
      venueName,
      venueType,
      contactName: oneLine(raw.contactName, 120),
      email,
      phone,
      city: oneLine(raw.city, 120),
      website,
      notes: text(raw.notes, 5000),
      status,
      nextFollowUpOn
    }
  }
}

export function validateVenueInput (raw: Record<string, unknown>): Validation<PartnerVenueInput> {
  const ambiance = pick(raw.ambiance, PARTNER_AMBIANCES, 'both')
  if (!ambiance) return { ok: false, error: 'Ambiance inconnue.' }
  const status = pick(raw.status, PARTNER_VENUE_STATUSES, 'draft')
  if (!status) return { ok: false, error: 'Statut de publication inconnu.' }
  const rawPhotos = Array.isArray(raw.photoUrls)
    ? raw.photoUrls
    : String(raw.photoUrls ?? '').split(/\s*\n\s*/)
  const photoUrls: string[] = []
  for (const entry of rawPhotos) {
    const cleaned = oneLine(entry, 500)
    if (!cleaned) continue
    let url: URL
    try { url = new URL(cleaned) } catch { return { ok: false, error: 'Adresse de photo invalide.' } }
    if (url.protocol !== 'https:') return { ok: false, error: 'Les photos doivent être servies en https.' }
    if (!photoUrls.includes(url.toString())) photoUrls.push(url.toString())
  }
  if (photoUrls.length > 12) return { ok: false, error: '12 photos au plus.' }
  const description = text(raw.description, 4000)
  if (status === 'published' && !description) {
    return { ok: false, error: 'Ajoutez une description avant de publier le lieu.' }
  }
  return {
    ok: true,
    value: {
      description,
      address: oneLine(raw.address, 300),
      openingHours: text(raw.openingHours, 1000),
      ambiance,
      photoUrls,
      status
    }
  }
}

export function validateOfferInput (raw: Record<string, unknown>): Validation<PartnerOfferInput> {
  const title = oneLine(raw.title, 160)
  if (!title) return { ok: false, error: "Le titre de l'offre est obligatoire." }
  const status = pick(raw.status, PARTNER_OFFER_STATUSES, 'draft')
  if (!status) return { ok: false, error: "Statut d'offre inconnu." }
  const promoCode = oneLine(raw.promoCode, 40)
  if (promoCode && !/^[A-Za-z0-9_-]{2,40}$/.test(promoCode)) {
    return { ok: false, error: 'Le code promo ne contient que des lettres, chiffres, - ou _.' }
  }
  const validFrom = normalizeDate(raw.validFrom)
  const validUntil = normalizeDate(raw.validUntil)
  if (validFrom === undefined || validUntil === undefined) return { ok: false, error: 'Date de validité invalide.' }
  if (validFrom && validUntil && validUntil < validFrom) {
    return { ok: false, error: 'La fin de validité précède son début.' }
  }
  return {
    ok: true,
    value: {
      title,
      description: text(raw.description, 2000),
      promoCode: promoCode ? promoCode.toUpperCase() : null,
      validFrom,
      validUntil,
      status
    }
  }
}

export function validateTemplateInput (raw: Record<string, unknown>): Validation<{ name: string; subject: string; body: string }> {
  const name = oneLine(raw.name, 120)
  const subject = oneLine(raw.subject, 200)
  const body = text(raw.body, 10000)
  if (!name) return { ok: false, error: 'Le nom du modèle est obligatoire.' }
  if (!subject) return { ok: false, error: "L'objet est obligatoire." }
  if (!body) return { ok: false, error: 'Le texte du message est obligatoire.' }
  return { ok: true, value: { name, subject, body } }
}

const TYPE_ALIASES: Record<string, PartnerVenueType> = {
  restaurant: 'restaurant',
  resto: 'restaurant',
  love_room: 'love_room',
  'love room': 'love_room',
  loveroom: 'love_room',
  'love-room': 'love_room',
  club: 'club',
  bar: 'bar',
  spa: 'spa',
  other: 'other',
  autre: 'other',
  'autre lieu': 'other'
}

export function parseVenueType (value: string): PartnerVenueType | null {
  const key = value.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  if (!key) return 'other'
  return TYPE_ALIASES[key] ?? null
}

export type PartnerImportRow = { line: number; venueName: string; email: string | null; venueType: PartnerVenueType; city: string | null }
export type PartnerImportError = { line: number; message: string }

/**
 * Reads pasted lines `nom ; email ; type ; ville`. Blank lines and lines
 * starting with # are ignored; email, type and city are optional.
 */
export function parsePartnerImport (input: string): { rows: PartnerImportRow[]; errors: PartnerImportError[] } {
  const rows: PartnerImportRow[] = []
  const errors: PartnerImportError[] = []
  const seen = new Set<string>()
  const lines = String(input ?? '').split(/\r?\n/)
  let counted = 0
  lines.forEach((raw, index) => {
    const line = index + 1
    const trimmed = raw.trim()
    if (!trimmed || trimmed.startsWith('#')) return
    counted += 1
    if (counted > PARTNER_IMPORT_MAX_LINES) {
      if (counted === PARTNER_IMPORT_MAX_LINES + 1) errors.push({ line, message: `${PARTNER_IMPORT_MAX_LINES} lignes au plus par import.` })
      return
    }
    const [name = '', email = '', type = '', city = '', ...extra] = trimmed.split(';').map(part => part.trim())
    if (extra.some(Boolean)) { errors.push({ line, message: 'Trop de colonnes (attendu : nom ; email ; type ; ville).' }); return }
    const venueName = oneLine(name, 160)
    if (!venueName) { errors.push({ line, message: 'Nom du lieu manquant.' }); return }
    const normalizedEmail = normalizeEmail(email)
    if (normalizedEmail && !isValidEmail(normalizedEmail)) { errors.push({ line, message: `Adresse email invalide : ${email}` }); return }
    if (normalizedEmail && seen.has(normalizedEmail)) { errors.push({ line, message: `Adresse en double dans le texte : ${normalizedEmail}` }); return }
    const venueType = parseVenueType(type)
    if (!venueType) { errors.push({ line, message: `Type de lieu inconnu : ${type}` }); return }
    if (normalizedEmail) seen.add(normalizedEmail)
    rows.push({ line, venueName, email: normalizedEmail, venueType, city: oneLine(city, 120) })
  })
  return { rows, errors }
}

/**
 * Fills {{placeholders}}. Unknown or empty placeholders are left empty, and
 * the space before them is dropped when a comma or full stop follows
 * (« Bonjour {{contact_name}}, » becomes « Bonjour, »).
 */
export function renderPartnerTemplate (template: string, values: Record<string, string | null | undefined>): string {
  return String(template ?? '').replace(/([ \t]*)\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, space: string, key: string, offset: number, whole: string) => {
    const value = Object.prototype.hasOwnProperty.call(values, key) ? String(values[key] ?? '').trim() : ''
    if (value) return space + value
    const next = whole.charAt(offset + match.length)
    return next === ',' || next === '.' ? '' : space
  })
}

export function partnerTemplateValues (partner: Pick<Partner, 'venueName' | 'contactName'>, unsubscribeUrl: string) {
  return {
    venue_name: partner.venueName,
    contact_name: partner.contactName ?? '',
    unsubscribe_url: unsubscribeUrl
  }
}

export function optOutFooterText (unsubscribeUrl: string) {
  return `—\nVous recevez ce message car votre établissement pourrait intéresser les membres de Joug Rencontre. Pour ne plus être contacté : ${unsubscribeUrl}`
}

export const DEFAULT_PARTNER_TEMPLATES: ReadonlyArray<Omit<PartnerEmailTemplate, 'updatedAt'>> = [
  {
    key: 'approche_1',
    name: 'Première approche',
    subject: 'Joug Rencontre — proposition de partenariat pour {{venue_name}}',
    body: `Bonjour {{contact_name}},

Je me permets de vous écrire au nom de Joug Rencontre, un cercle privé de rencontres entre adultes à Paris. Nous faisons le choix de la qualité plutôt que du volume : nos membres sont attentifs, discrets, et recherchent des lieux élégants où se retrouver, à deux ou à plusieurs.

{{venue_name}} correspond à l'esprit que nos membres apprécient. Nous aimerions vous proposer un partenariat simple : présenter votre établissement à nos membres et, si vous le souhaitez, leur réserver une attention particulière.

Seriez-vous disponible pour un court échange dans les prochains jours, par téléphone ou sur place ?

Avec nos remerciements pour votre attention,

${PARTNER_EMAIL_SIGNATURE}`
  },
  {
    key: 'relance',
    name: 'Relance',
    subject: 'Joug Rencontre — suite à notre message',
    body: `Bonjour {{contact_name}},

Je reviens vers vous au sujet du partenariat que nous vous avons proposé pour {{venue_name}}. Nous savons que votre agenda est chargé et serions heureux d'en parler au moment qui vous conviendra.

Pour mémoire, Joug Rencontre est un cercle privé de rencontres entre adultes à Paris, attaché à la discrétion et à la qualité. Nos membres cherchent de belles adresses où se retrouver, et la vôtre leur plairait.

Une simple réponse à ce message suffit pour convenir d'un échange.

Bien cordialement,

${PARTNER_EMAIL_SIGNATURE}`
  },
  {
    key: 'bienvenue_partenaire',
    name: 'Bienvenue au partenaire',
    subject: 'Bienvenue parmi les partenaires de Joug Rencontre',
    body: `Bonjour {{contact_name}},

Nous sommes ravis de compter {{venue_name}} parmi les partenaires de Joug Rencontre et vous remercions de votre confiance.

Pour présenter votre établissement à nos membres, il nous serait utile de recevoir une courte description, votre adresse, vos horaires et quelques photos. Si vous souhaitez réserver une offre à nos membres, indiquez-nous ses conditions et sa durée.

Nous préparerons la présentation et vous la soumettrons avant toute publication.

Au plaisir de travailler ensemble,

${PARTNER_EMAIL_SIGNATURE}`
  },
  {
    key: 'proposition_offre',
    name: "Proposition d'offre",
    subject: 'Une offre réservée aux membres de Joug Rencontre ?',
    body: `Bonjour {{contact_name}},

Pour faire connaître {{venue_name}} auprès de nos membres, nous vous proposons de leur réserver une offre : une attention à l'arrivée, un tarif préférentiel ou une réservation prioritaire, selon ce qui vous convient.

Nous lui associerons un code promotionnel dédié et la présenterons à nos membres. Vous en fixez librement les conditions et la durée, et pouvez y mettre fin à tout moment.

Si l'idée vous intéresse, il vous suffit de nous répondre en nous indiquant l'offre envisagée.

Bien cordialement,

${PARTNER_EMAIL_SIGNATURE}`
  }
]
