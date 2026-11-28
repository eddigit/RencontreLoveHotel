// Partner venue recruiting (admin « Partenaires » tab): shared types,
// validation, import parsing and email templates. Pure module: it is used by
// the server actions and by the admin client components alike.

export const PARTNER_VENUE_TYPES = ['restaurant', 'love_room', 'club', 'bar', 'spa', 'hotel', 'theatre', 'sauna', 'other'] as const
export type PartnerVenueType = typeof PARTNER_VENUE_TYPES[number]

/** Pipeline order, then the side exits (« À relancer », « Non intéressé », « Sans suite »). */
export const PARTNER_STATUSES = [
  'to_qualify', 'to_contact', 'contacted', 'interested', 'meeting_planned', 'meeting_done',
  'in_discussion', 'partner', 'to_follow_up', 'declined', 'no_follow_up'
] as const
export type PartnerStatus = typeof PARTNER_STATUSES[number]

/** Statuses that close the file with a reason (« motif de refus ou de perte »). */
export const PARTNER_LOST_STATUSES: readonly PartnerStatus[] = ['declined', 'no_follow_up']

export const PARTNER_SCOPES = ['core', 'complementary', 'to_confirm'] as const
export type PartnerScope = typeof PARTNER_SCOPES[number]

export const PARTNER_POSSIBLE_OFFERS = ['joint_event', 'member_benefit', 'cross_visibility', 'ticketing'] as const
export type PartnerPossibleOffer = typeof PARTNER_POSSIBLE_OFFERS[number]

export const PARTNER_CONTACT_CHANNELS = ['email', 'phone', 'visit', 'meeting', 'message', 'other'] as const
export type PartnerContactChannel = typeof PARTNER_CONTACT_CHANNELS[number]

export const PARTNER_PRIORITIES = [1, 2, 3, 4, 5] as const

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
  hotel: 'Hôtel',
  theatre: 'Théâtre / cabaret',
  sauna: 'Sauna',
  other: 'Autre lieu'
}

export const PARTNER_STATUS_LABELS: Record<PartnerStatus, string> = {
  to_qualify: 'À qualifier',
  to_contact: 'À contacter',
  contacted: 'Contacté',
  interested: 'Intéressé',
  meeting_planned: 'RDV planifié',
  meeting_done: 'RDV réalisé',
  in_discussion: 'Proposition envoyée / en discussion',
  partner: 'Partenariat conclu',
  to_follow_up: 'À relancer',
  declined: 'Non intéressé',
  no_follow_up: 'Sans suite'
}

export const PARTNER_SCOPE_LABELS: Record<PartnerScope, string> = {
  core: 'Cœur de cible',
  complementary: 'Complémentaire',
  to_confirm: 'À confirmer'
}

export const POSSIBLE_OFFER_LABELS: Record<PartnerPossibleOffer, string> = {
  joint_event: 'Événement commun',
  member_benefit: 'Avantage membres',
  cross_visibility: 'Visibilité croisée',
  ticketing: 'Billetterie'
}

export const CONTACT_CHANNEL_LABELS: Record<PartnerContactChannel, string> = {
  email: 'E-mail',
  phone: 'Téléphone',
  visit: 'Visite',
  meeting: 'Rendez-vous',
  message: 'Messagerie',
  other: 'Autre'
}

export const PRIORITY_LABELS: Record<number, string> = {
  1: '1 — très haute',
  2: '2 — haute',
  3: '3 — normale',
  4: '4 — basse',
  5: '5 — très basse'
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
  contact_opposed: 'opposition au contact',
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
  // Maillage
  category: string | null
  subcategory: string | null
  brandGroup: string | null
  siteLabel: string | null
  address: string | null
  postalCode: string | null
  arrondissement: number | null
  district: string | null
  contactFormUrl: string | null
  contactRole: string | null
  sourceUrl: string | null
  sourceLevel: string | null
  verifiedOn: string | null
  scope: PartnerScope | null
  priority: number | null
  possibleOffers: PartnerPossibleOffer[]
  /** Note from the imported file; the admin's own text stays in `notes`. */
  sourceNote: string | null
  importKey: string | null
  // Prospection
  owner: string | null
  lastContactChannel: PartnerContactChannel | null
  nextAction: string | null
  meetingOn: string | null
  meetingReport: string | null
  lossReason: string | null
  contactOpposed: boolean
  agreementOn: string | null
  agreementFormula: string | null
  partnerReferent: string | null
  reviewOn: string | null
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
  category: string | null
  subcategory: string | null
  brandGroup: string | null
  siteLabel: string | null
  address: string | null
  postalCode: string | null
  arrondissement: number | null
  district: string | null
  contactFormUrl: string | null
  contactRole: string | null
  sourceUrl: string | null
  sourceLevel: string | null
  verifiedOn: string | null
  scope: PartnerScope | null
  priority: number | null
  possibleOffers: PartnerPossibleOffer[]
  owner: string | null
  nextAction: string | null
  meetingOn: string | null
  meetingReport: string | null
  lossReason: string | null
  contactOpposed: boolean
  agreementOn: string | null
  agreementFormula: string | null
  partnerReferent: string | null
  reviewOn: string | null
}

export type PartnerInteraction = {
  id: string
  partnerId: string
  occurredAt: string | null
  channel: PartnerContactChannel
  summary: string
  createdAt: string | null
}

export type PartnerInteractionInput = {
  /** `YYYY-MM-DDTHH:MM` in Paris time, or null for now. */
  occurredAt: string | null
  channel: PartnerContactChannel
  summary: string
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

/** 750xx (and 75116) to the Paris arrondissement 1–20; anything else gives null. */
export function arrondissementFromPostalCode (postalCode: string | null | undefined): number | null {
  const code = String(postalCode ?? '').trim()
  if (code === '75116') return 16
  const match = /^750(\d{2})$/.exec(code)
  if (!match) return null
  const value = Number(match[1])
  return value >= 1 && value <= 20 ? value : null
}

function bool (value: unknown): boolean {
  return value === true || value === 'true' || value === 'on' || value === '1' || value === 1
}

function listOf<T extends string> (value: unknown, allowed: readonly T[]): T[] | null {
  const parts = Array.isArray(value) ? value.map(String) : String(value ?? '').split(',')
  const result: T[] = []
  for (const part of parts.map(entry => entry.trim()).filter(Boolean)) {
    if (!allowed.includes(part as T)) return null
    if (!result.includes(part as T)) result.push(part as T)
  }
  return result
}

const PHONE_PATTERN = /^[0-9+().\s-]{4,40}$/
const POSTAL_PATTERN = /^\d{5}$/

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
  const contactFormUrl = normalizeUrl(raw.contactFormUrl)
  if (contactFormUrl === undefined) return { ok: false, error: 'Adresse du formulaire de contact invalide.' }
  const sourceUrl = normalizeUrl(raw.sourceUrl)
  if (sourceUrl === undefined) return { ok: false, error: 'Adresse de la source invalide.' }
  const nextFollowUpOn = normalizeDate(raw.nextFollowUpOn)
  if (nextFollowUpOn === undefined) return { ok: false, error: 'Date de relance invalide.' }
  const verifiedOn = normalizeDate(raw.verifiedOn)
  const meetingOn = normalizeDate(raw.meetingOn)
  const agreementOn = normalizeDate(raw.agreementOn)
  const reviewOn = normalizeDate(raw.reviewOn)
  if (verifiedOn === undefined) return { ok: false, error: 'Date de vérification invalide.' }
  if (meetingOn === undefined) return { ok: false, error: 'Date de RDV invalide.' }
  if (agreementOn === undefined) return { ok: false, error: 'Date d’accord invalide.' }
  if (reviewOn === undefined) return { ok: false, error: 'Date de revue invalide.' }
  const phone = oneLine(raw.phone, 40)
  if (phone && !PHONE_PATTERN.test(phone)) return { ok: false, error: 'Numéro de téléphone invalide.' }
  const postalCode = oneLine(raw.postalCode, 10)
  if (postalCode && !POSTAL_PATTERN.test(postalCode)) return { ok: false, error: 'Code postal invalide (5 chiffres).' }
  const scope = raw.scope === null || raw.scope === undefined || raw.scope === '' ? null : pick(raw.scope, PARTNER_SCOPES, 'core')
  if (scope === null && raw.scope) return { ok: false, error: 'Périmètre inconnu.' }
  let priority: number | null = null
  if (raw.priority !== null && raw.priority !== undefined && String(raw.priority).trim() !== '') {
    priority = Number(raw.priority)
    if (!Number.isInteger(priority) || priority < 1 || priority > 5) return { ok: false, error: 'La priorité va de 1 à 5.' }
  }
  const possibleOffers = listOf(raw.possibleOffers, PARTNER_POSSIBLE_OFFERS)
  if (!possibleOffers) return { ok: false, error: 'Offre envisageable inconnue.' }
  const lossReason = text(raw.lossReason, 1000)
  const agreementFormula = oneLine(raw.agreementFormula, 300)
  if (PARTNER_LOST_STATUSES.includes(status) && !lossReason) {
    return { ok: false, error: 'Indiquez le motif de refus ou d’arrêt.' }
  }
  if (status === 'partner' && (!agreementOn || !agreementFormula)) {
    return { ok: false, error: 'Pour un partenariat conclu, indiquez la date d’accord et la formule retenue.' }
  }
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
      nextFollowUpOn,
      category: oneLine(raw.category, 160),
      subcategory: oneLine(raw.subcategory, 160),
      brandGroup: oneLine(raw.brandGroup, 120),
      siteLabel: oneLine(raw.siteLabel, 120),
      address: oneLine(raw.address, 300),
      postalCode,
      arrondissement: arrondissementFromPostalCode(postalCode),
      district: oneLine(raw.district, 120),
      contactFormUrl,
      contactRole: oneLine(raw.contactRole, 160),
      sourceUrl,
      sourceLevel: oneLine(raw.sourceLevel, 120),
      verifiedOn,
      scope,
      priority,
      possibleOffers,
      owner: oneLine(raw.owner, 120),
      nextAction: oneLine(raw.nextAction, 300),
      meetingOn,
      meetingReport: text(raw.meetingReport, 5000),
      lossReason,
      contactOpposed: bool(raw.contactOpposed),
      agreementOn,
      agreementFormula,
      partnerReferent: oneLine(raw.partnerReferent, 160),
      reviewOn
    }
  }
}

/** `YYYY-MM-DDTHH:MM` (or a bare date), checked; empty means now. */
export function validateInteractionInput (raw: Record<string, unknown>): Validation<PartnerInteractionInput> {
  const channel = pick(raw.channel, PARTNER_CONTACT_CHANNELS, 'other')
  if (!channel) return { ok: false, error: 'Canal inconnu.' }
  const summary = text(raw.summary, 4000)
  if (!summary) return { ok: false, error: 'Résumez l’échange en quelques mots.' }
  const when = oneLine(raw.occurredAt, 16)
  let occurredAt: string | null = null
  if (when) {
    const match = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(when)
    if (!match || !normalizeDate(match[1])) return { ok: false, error: 'Date de l’échange invalide.' }
    const hours = Number(match[2] ?? 12)
    const minutes = Number(match[3] ?? 0)
    if (hours > 23 || minutes > 59) return { ok: false, error: 'Heure de l’échange invalide.' }
    occurredAt = `${match[1]}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
  }
  return { ok: true, value: { occurredAt, channel, summary } }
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

// ---------------------------------------------------------------------------
// Vitrine membres (« Nos partenaires »)

export const PARTNER_SHOWCASE_PATH = '/partenaires'
/** Static pages under /partenaires that a slug must never shadow. */
export const RESERVED_PARTNER_SLUGS: readonly string[] = ['ne-plus-contacter']
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
/** A record id is never a public address: /partenaires/<uuid> stays a 404. */
const UUID_LIKE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
export const PARTNER_SLUG_MAX = 80
export const PARTNER_FEATURED_RANK_MAX = 99

export type PartnerShowcaseSettings = {
  featured: boolean
  featuredRank: number | null
  publicSlug: string | null
  headline: string | null
  coverPhotoUrl: string | null
}

/** Lowercase ASCII words joined by hyphens: « Love Hôtel Châtelet » → love-hotel-chatelet. */
export function slugifyPartnerName (name: string): string {
  return normalizeLabel(name).split(' ').filter(Boolean).join('-').slice(0, PARTNER_SLUG_MAX).replace(/-+$/, '')
}

export function isValidPartnerSlug (value: unknown): value is string {
  return typeof value === 'string' &&
    value.length >= 2 && value.length <= PARTNER_SLUG_MAX &&
    SLUG_PATTERN.test(value) &&
    !UUID_LIKE.test(value) &&
    !RESERVED_PARTNER_SLUGS.includes(value)
}

/** The https URL, or null: anything else (http, javascript:, relative…) is not shown. */
export function safePhotoUrl (value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

/** http(s) links only, for « Réserver / contacter ». */
export function safeExternalUrl (value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null
  } catch {
    return null
  }
}

export function validateShowcaseInput (raw: Record<string, unknown>): Validation<PartnerShowcaseSettings> {
  const featured = bool(raw.featured)
  const rankText = String(raw.featuredRank ?? '').trim()
  let featuredRank: number | null = null
  if (rankText) {
    const rank = Number(rankText)
    if (!Number.isInteger(rank) || rank < 1 || rank > PARTNER_FEATURED_RANK_MAX) {
      return { ok: false, error: `Le rang est un nombre entier de 1 à ${PARTNER_FEATURED_RANK_MAX}.` }
    }
    featuredRank = rank
  }
  const slugText = String(raw.publicSlug ?? '').trim().toLowerCase()
  if (slugText && !isValidPartnerSlug(slugText)) {
    return {
      ok: false,
      error: RESERVED_PARTNER_SLUGS.includes(slugText)
        ? 'Cette adresse publique est réservée.'
        : 'Adresse publique : lettres minuscules sans accent, chiffres et tirets (2 à 80 caractères).'
    }
  }
  // Same rule as the venue photos (validateVenueInput): an absolute https URL.
  const coverText = oneLine(raw.coverPhotoUrl, 500)
  let coverPhotoUrl: string | null = null
  if (coverText) {
    let url: URL
    try { url = new URL(coverText) } catch { return { ok: false, error: 'Adresse de la photo de couverture invalide.' } }
    if (url.protocol !== 'https:') return { ok: false, error: 'Les photos doivent être servies en https.' }
    coverPhotoUrl = url.toString()
  }
  if (featured && !slugText) {
    return { ok: false, error: 'Donnez une adresse publique au partenaire avant de le mettre à la une.' }
  }
  return {
    ok: true,
    value: {
      featured,
      featuredRank: featured ? featuredRank : null,
      publicSlug: slugText || null,
      headline: oneLine(raw.headline, 160),
      coverPhotoUrl
    }
  }
}

/** Same rule as the member pages' SQL: active, and today (Paris) within the optional bounds. */
export function isOfferVisibleToMembers (
  offer: Pick<PartnerOffer, 'status' | 'validFrom' | 'validUntil'>,
  parisToday: string
): boolean {
  if (offer.status !== 'active') return false
  if (offer.validFrom && offer.validFrom > parisToday) return false
  if (offer.validUntil && offer.validUntil < parisToday) return false
  return true
}

/** `YYYY-MM-DD` for today in Paris. */
export function parisDate (now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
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
  hotel: 'hotel',
  theatre: 'theatre',
  cabaret: 'theatre',
  sauna: 'sauna',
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
    if (extra.some(Boolean)) { errors.push({ line, message: 'Trop de colonnes (attendu : nom ; email ; type ; ville). Pour un fichier CSV avec en-têtes, utilisez l’import de prospects.' }); return }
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

// ---------------------------------------------------------------------------
// Prospect file import (CSV, « ; », double-quoted fields, French headers)

export type CsvRecord = { line: number; fields: string[] }

/**
 * RFC 4180-style reader with a configurable separator: fields may be quoted,
 * quotes are doubled inside quoted fields, quoted fields may hold separators
 * and line breaks. Tolerates a UTF-8 BOM and CRLF. Blank lines are skipped.
 * `line` is the physical line where the record starts (1-based).
 */
export function parseCsv (input: string, separator = ';'): { records: CsvRecord[]; error: string | null } {
  const textInput = String(input ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const records: CsvRecord[] = []
  let fields: string[] = []
  let field = ''
  let quoted = false
  let fieldStarted = false
  let line = 1
  let recordLine = 1
  const endRecord = () => {
    fields.push(field)
    if (fields.length > 1 || fields[0].trim() !== '' || fieldStarted) records.push({ line: recordLine, fields })
    fields = []; field = ''; fieldStarted = false
  }
  for (let i = 0; i < textInput.length; i++) {
    const char = textInput[i]
    if (quoted) {
      if (char === '"') {
        if (textInput[i + 1] === '"') { field += '"'; i++ } else quoted = false
      } else {
        if (char === '\n') line++
        field += char
      }
      continue
    }
    if (char === '"' && field.trim() === '') { quoted = true; field = ''; fieldStarted = true; continue }
    if (char === separator) { fields.push(field); field = ''; fieldStarted = true; continue }
    if (char === '\n') { endRecord(); line++; recordLine = line; continue }
    field += char
  }
  if (quoted) return { records, error: `Guillemet non refermé (enregistrement commençant ligne ${recordLine}).` }
  if (field !== '' || fields.length > 0 || fieldStarted) endRecord()
  return { records, error: null }
}

export type ProspectField =
  | 'venueName' | 'category' | 'address' | 'postalCode' | 'phone' | 'email' | 'contactRole'
  | 'scope' | 'sourceLevel' | 'verifiedOn' | 'sourceUrl' | 'sourceNote'

/** Lowercase, accents and punctuation removed, spaces collapsed. */
export function normalizeLabel (value: string): string {
  return String(value ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const PROSPECT_HEADER_ALIASES: Record<string, ProspectField> = {
  etablissement: 'venueName',
  nom: 'venueName',
  'nom du lieu': 'venueName',
  categorie: 'category',
  adresse: 'address',
  'code postal': 'postalCode',
  cp: 'postalCode',
  'telephone public': 'phone',
  telephone: 'phone',
  'e mail public': 'email',
  'email public': 'email',
  'e mail': 'email',
  email: 'email',
  'contact a demander': 'contactRole',
  perimetre: 'scope',
  'niveau de source': 'sourceLevel',
  'niveau de preuve': 'sourceLevel',
  'verifie le': 'verifiedOn',
  'date de verification': 'verifiedOn',
  'source principale': 'sourceUrl',
  source: 'sourceUrl',
  'note angle propose': 'sourceNote',
  note: 'sourceNote',
  notes: 'sourceNote'
}

export const PROSPECT_FIELD_LABELS: Record<ProspectField, string> = {
  venueName: 'Établissement',
  category: 'Catégorie',
  address: 'Adresse',
  postalCode: 'Code postal',
  phone: 'Téléphone public',
  email: 'E-mail public',
  contactRole: 'Contact à demander',
  scope: 'Périmètre',
  sourceLevel: 'Niveau de source',
  verifiedOn: 'Vérifié le',
  sourceUrl: 'Source principale',
  sourceNote: 'Note / angle proposé'
}

/** Column index to field; unknown headers are ignored, a repeated one is an error. */
export function mapProspectHeaders (headers: string[]): { columns: Array<ProspectField | null>; error: string | null; ignored: string[] } {
  const columns: Array<ProspectField | null> = []
  const ignored: string[] = []
  const seen = new Set<ProspectField>()
  for (const header of headers) {
    const field = PROSPECT_HEADER_ALIASES[normalizeLabel(header)] ?? null
    if (field && seen.has(field)) return { columns, error: `Colonne en double : « ${header.trim()} ».`, ignored }
    if (field) seen.add(field); else if (header.trim()) ignored.push(header.trim())
    columns.push(field)
  }
  if (!seen.has('venueName')) return { columns, error: 'Colonne « Établissement » introuvable dans la première ligne.', ignored }
  return { columns, error: null, ignored }
}

/** `dd/mm/yyyy` (or `yyyy-mm-dd`) to `yyyy-mm-dd`; empty gives null, invalid undefined. */
export function parseFrenchDate (value: unknown): string | null | undefined {
  const cleaned = oneLine(value, 20)
  if (!cleaned) return null
  const match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(cleaned)
  if (match) return normalizeDate(`${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`)
  return normalizeDate(cleaned)
}

export function normalizePartnerName (name: string): string {
  return normalizeLabel(name)
}

/** Identity of an imported establishment: normalized name + `|` + postal code. */
export function partnerImportKey (name: string, postalCode: string | null | undefined): string {
  return `${normalizePartnerName(name)}|${String(postalCode ?? '').trim()}`
}

export function parseScope (value: unknown): PartnerScope | null | undefined {
  const key = normalizeLabel(String(value ?? ''))
  if (!key) return null
  if (key === 'coeur de cible' || key === 'coeur' || key === 'core') return 'core'
  if (key === 'complementaire' || key === 'complementary') return 'complementary'
  if (key === 'a confirmer' || key === 'to confirm') return 'to_confirm'
  return undefined
}

/** Status given on creation only: the core targets go straight to « À contacter ». */
export function initialStatusForScope (scope: PartnerScope | null): PartnerStatus {
  return scope === 'core' ? 'to_contact' : 'to_qualify'
}

const CATEGORY_KEYWORDS: Array<[RegExp, PartnerVenueType]> = [
  [/\blove ?rooms?\b/, 'love_room'],
  [/\bhotels?\b/, 'hotel'],
  [/\btheatres?\b/, 'theatre'],
  [/\bcabarets?\b/, 'theatre'],
  [/\bclubs?\b/, 'club'],
  [/\bsaunas?\b/, 'sauna'],
  [/\bspas?\b/, 'spa'],
  [/\brestaurants?\b/, 'restaurant'],
  [/\bbars?\b/, 'bar']
]

/** The venue type whose keyword comes first in the category text (« Club et sauna » is a club). */
export function categoryToVenueType (category: string | null | undefined): PartnerVenueType {
  const key = normalizeLabel(String(category ?? ''))
  let best: { index: number; type: PartnerVenueType } | null = null
  for (const [pattern, type] of CATEGORY_KEYWORDS) {
    const match = pattern.exec(key)
    if (match && (!best || match.index < best.index)) best = { index: match.index, type }
  }
  return best?.type ?? 'other'
}

/** Known groups whose sites are distinct records by design. */
const BRAND_GROUPS: Array<{ prefix: string; label: string }> = [
  { prefix: 'love hotel paris', label: 'Love Hôtel' }
]

export function brandGroupFor (name: string): { brandGroup: string; siteLabel: string | null } | null {
  const normalized = normalizePartnerName(name)
  for (const group of BRAND_GROUPS) {
    if (normalized === group.prefix || normalized.startsWith(`${group.prefix} `)) {
      const words = group.prefix.split(' ').length
      const rest = String(name).trim().split(/\s+/).slice(words).join(' ').trim()
      return { brandGroup: group.label, siteLabel: rest || null }
    }
  }
  return null
}

export type ProspectImportRow = {
  line: number
  venueName: string
  venueType: PartnerVenueType
  category: string | null
  brandGroup: string | null
  siteLabel: string | null
  address: string | null
  postalCode: string | null
  arrondissement: number | null
  phone: string | null
  email: string | null
  contactRole: string | null
  scope: PartnerScope | null
  sourceLevel: string | null
  verifiedOn: string | null
  sourceUrl: string | null
  sourceNote: string | null
  importKey: string
}

export type ProspectImportError = { line: number; venueName: string; message: string }

export function parseProspectCsv (input: string): { rows: ProspectImportRow[]; errors: ProspectImportError[]; fatal: string | null; ignoredColumns: string[] } {
  const { records, error } = parseCsv(input, ';')
  if (error) return { rows: [], errors: [], fatal: error, ignoredColumns: [] }
  if (records.length === 0) return { rows: [], errors: [], fatal: 'Le fichier est vide.', ignoredColumns: [] }
  const [header, ...body] = records
  const { columns, error: headerError, ignored } = mapProspectHeaders(header.fields)
  if (headerError) return { rows: [], errors: [], fatal: headerError, ignoredColumns: ignored }
  if (body.length === 0) return { rows: [], errors: [], fatal: 'Aucune ligne de données sous les en-têtes.', ignoredColumns: ignored }
  if (body.length > PARTNER_IMPORT_MAX_LINES) return { rows: [], errors: [], fatal: `${PARTNER_IMPORT_MAX_LINES} lignes au plus par import.`, ignoredColumns: ignored }

  const rows: ProspectImportRow[] = []
  const errors: ProspectImportError[] = []
  for (const record of body) {
    const values: Partial<Record<ProspectField, string>> = {}
    columns.forEach((field, index) => { if (field) values[field] = record.fields[index] ?? '' })
    const venueName = oneLine(values.venueName, 160)
    const fail = (message: string) => errors.push({ line: record.line, venueName: venueName ?? '', message })
    if (record.fields.length > columns.length && record.fields.slice(columns.length).some(value => value.trim())) { fail('Plus de colonnes que d’en-têtes.'); continue }
    if (!venueName) { fail('Nom de l’établissement manquant.'); continue }
    const postalCode = oneLine(values.postalCode, 10)
    if (postalCode && !POSTAL_PATTERN.test(postalCode)) { fail(`Code postal invalide : ${postalCode}`); continue }
    const phone = oneLine(values.phone, 40)
    if (phone && !PHONE_PATTERN.test(phone)) { fail(`Téléphone invalide : ${phone}`); continue }
    const email = normalizeEmail(values.email)
    if (email && !isValidEmail(email)) { fail(`E-mail invalide : ${values.email?.trim()}`); continue }
    const scope = parseScope(values.scope)
    if (scope === undefined) { fail(`Périmètre inconnu : ${values.scope?.trim()} (attendu : Cœur de cible, Complémentaire ou À confirmer).`); continue }
    const verifiedOn = parseFrenchDate(values.verifiedOn)
    if (verifiedOn === undefined) { fail(`Date de vérification invalide : ${values.verifiedOn?.trim()} (attendu : jj/mm/aaaa).`); continue }
    const sourceUrl = normalizeUrl(values.sourceUrl)
    if (sourceUrl === undefined) { fail(`Source principale invalide : ${values.sourceUrl?.trim()}`); continue }
    const category = oneLine(values.category, 160)
    const group = brandGroupFor(venueName)
    rows.push({
      line: record.line,
      venueName,
      venueType: categoryToVenueType(category),
      category,
      brandGroup: group?.brandGroup ?? null,
      siteLabel: group?.siteLabel ?? null,
      address: oneLine(values.address, 300),
      postalCode,
      arrondissement: arrondissementFromPostalCode(postalCode),
      phone,
      email,
      contactRole: oneLine(values.contactRole, 160),
      scope,
      sourceLevel: oneLine(values.sourceLevel, 120),
      verifiedOn,
      sourceUrl,
      // Kept as written: an e-mail or phone in the note is never promoted to a contact field.
      sourceNote: text(values.sourceNote, 5000),
      importKey: partnerImportKey(venueName, postalCode)
    })
  }
  return { rows, errors, fatal: null, ignoredColumns: ignored }
}

/**
 * Columns an import may write on an existing record: identity, address,
 * contacts, source, scope and the file's note. Never the prospecting fields
 * (status, owner, dates, next action, meeting, agreement, opposition, notes).
 */
export const PARTNER_IMPORT_MESH_FIELDS = [
  ['venueName', 'venue_name'],
  ['category', 'category'],
  ['brandGroup', 'brand_group'],
  ['siteLabel', 'site_label'],
  ['address', 'address'],
  ['postalCode', 'postal_code'],
  ['arrondissement', 'arrondissement'],
  ['phone', 'phone'],
  ['email', 'email'],
  ['contactRole', 'contact_role'],
  ['scope', 'scope'],
  ['sourceLevel', 'source_level'],
  ['verifiedOn', 'verified_on'],
  ['sourceUrl', 'source_url'],
  ['sourceNote', 'source_note'],
  ['importKey', 'import_key']
] as const satisfies ReadonlyArray<readonly [keyof ProspectImportRow & keyof Partner, string]>

export type PartnerImportMeshField = typeof PARTNER_IMPORT_MESH_FIELDS[number][0]
export const PARTNER_IMPORT_UPDATABLE_COLUMNS: readonly string[] = PARTNER_IMPORT_MESH_FIELDS.map(([, column]) => column)

const MESH_FIELD_LABELS: Record<PartnerImportMeshField, string> = {
  venueName: 'nom',
  category: 'catégorie',
  brandGroup: 'groupe',
  siteLabel: 'site',
  address: 'adresse',
  postalCode: 'code postal',
  arrondissement: 'arrondissement',
  phone: 'téléphone',
  email: 'e-mail',
  contactRole: 'contact à demander',
  scope: 'périmètre',
  sourceLevel: 'niveau de source',
  verifiedOn: 'date de vérification',
  sourceUrl: 'source',
  sourceNote: 'note du fichier',
  importKey: 'clé d’import'
}

export const PARTNER_IMPORT_OUTCOMES = ['new', 'update', 'unchanged', 'duplicate_in_file', 'ambiguous', 'error'] as const
export type PartnerImportOutcome = typeof PARTNER_IMPORT_OUTCOMES[number]

export const IMPORT_OUTCOME_LABELS: Record<PartnerImportOutcome, string> = {
  new: 'Nouvelle fiche',
  update: 'Mise à jour',
  unchanged: 'Inchangée',
  duplicate_in_file: 'Doublon dans le fichier',
  ambiguous: 'À revoir',
  error: 'Erreur'
}

export type PartnerImportLine = {
  line: number
  venueName: string
  outcome: PartnerImportOutcome
  reason?: string
  /** French labels of the mesh fields that would change. */
  changes?: string[]
  warnings?: string[]
  partnerId?: string
  initialStatus?: PartnerStatus
}

export type PartnerImportTotals = Record<PartnerImportOutcome, number> & { lines: number }

export type PartnerImportPlan = {
  fatal: string | null
  ignoredColumns: string[]
  lines: PartnerImportLine[]
  totals: PartnerImportTotals
  inserts: Array<{ line: number; row: ProspectImportRow; status: PartnerStatus }>
  updates: Array<{ line: number; partnerId: string; row: ProspectImportRow; fields: PartnerImportMeshField[] }>
}

/** The existing record fields the classification reads. */
export type PartnerImportExisting = Pick<Partner, 'id' | 'venueName' | 'email' | PartnerImportMeshField>

function sameValue (a: unknown, b: unknown): boolean {
  if (typeof a === 'string' && typeof b === 'string') return a === b
  if (a === null || a === undefined) return b === null || b === undefined
  return String(a) === String(b)
}

function emptyTotals (): PartnerImportTotals {
  return { new: 0, update: 0, unchanged: 0, duplicate_in_file: 0, ambiguous: 0, error: 0, lines: 0 }
}

/**
 * Pure: compares the file to the existing records and decides, per line,
 * what an import would do. Nothing is written here.
 * - Identity is `import_key` (normalized name | postal code); a record
 *   created by hand matches when its name and postal code give the same key.
 * - Same normalized name with another postal code, or the same e-mail under
 *   another name, is `ambiguous` and left out, unless both records belong
 *   to the same brand group (distinct sites by design).
 * - An empty cell never erases a stored value.
 */
export function planPartnerImport (input: string, existing: PartnerImportExisting[]): PartnerImportPlan {
  const parsed = parseProspectCsv(input)
  const plan: PartnerImportPlan = { fatal: parsed.fatal, ignoredColumns: parsed.ignoredColumns, lines: [], totals: emptyTotals(), inserts: [], updates: [] }
  if (parsed.fatal) return plan

  const byLine = new Map<number, PartnerImportLine>()
  for (const error of parsed.errors) byLine.set(error.line, { line: error.line, venueName: error.venueName, outcome: 'error', reason: error.message })

  // 1. Duplicates inside the file: the first occurrence of a key wins.
  const firstByKey = new Map<string, ProspectImportRow>()
  const candidates: ProspectImportRow[] = []
  for (const row of parsed.rows) {
    const first = firstByKey.get(row.importKey)
    if (first) {
      byLine.set(row.line, { line: row.line, venueName: row.venueName, outcome: 'duplicate_in_file', reason: `Même établissement que la ligne ${first.line}.` })
    } else {
      firstByKey.set(row.importKey, row)
      candidates.push(row)
    }
  }

  const sameGroup = (a: { brandGroup: string | null }, b: { brandGroup: string | null }) => Boolean(a.brandGroup) && a.brandGroup === b.brandGroup
  const ambiguous = new Map<number, string>()
  const flag = (row: ProspectImportRow, reason: string) => { if (!ambiguous.has(row.line)) ambiguous.set(row.line, reason) }

  // 2. Ambiguities inside the file.
  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const a = candidates[i]
      const b = candidates[j]
      if (sameGroup(a, b)) continue
      const nameA = normalizePartnerName(a.venueName)
      const nameB = normalizePartnerName(b.venueName)
      if (nameA === nameB) {
        flag(a, `Même nom qu’à la ligne ${b.line} avec un autre code postal.`)
        flag(b, `Même nom qu’à la ligne ${a.line} avec un autre code postal.`)
      } else if (a.email && a.email === b.email) {
        flag(a, `Même e-mail qu’à la ligne ${b.line} (« ${b.venueName} »).`)
        flag(b, `Même e-mail qu’à la ligne ${a.line} (« ${a.venueName} »).`)
      }
    }
  }

  // 3. Against the records already in the base.
  const keyOf = (partner: PartnerImportExisting) => partner.importKey ?? partnerImportKey(partner.venueName, partner.postalCode)
  const claimedEmails = new Set<string>()
  for (const row of candidates) {
    if (ambiguous.has(row.line)) continue
    const warnings: string[] = []
    const name = normalizePartnerName(row.venueName)
    const match = existing.find(partner => keyOf(partner) === row.importKey)
    const sameName = existing.filter(partner => partner !== match && normalizePartnerName(partner.venueName) === name && !sameGroup(partner, row))
    if (!match && sameName.length > 0) {
      const other = sameName[0]
      flag(row, `« ${other.venueName} » existe déjà avec ${other.postalCode ? `le code postal ${other.postalCode}` : 'un code postal inconnu'}.`)
      continue
    }
    let email = row.email
    const emailOwner = email ? existing.find(partner => partner !== match && partner.email?.toLowerCase() === email) : undefined
    if (emailOwner) {
      if (!sameGroup(emailOwner, row)) {
        flag(row, `L’e-mail ${email} est déjà celui de « ${emailOwner.venueName} ».`)
        continue
      }
      warnings.push(`E-mail déjà utilisé par « ${emailOwner.venueName} » (même groupe) : laissé vide sur cette fiche.`)
      email = null
    } else if (email && claimedEmails.has(email)) {
      warnings.push('E-mail déjà retenu pour un autre site du même groupe : laissé vide sur cette fiche.')
      email = null
    }
    if (email) claimedEmails.add(email)
    const effective: ProspectImportRow = { ...row, email }

    if (!match) {
      const status = initialStatusForScope(effective.scope)
      plan.inserts.push({ line: row.line, row: effective, status })
      byLine.set(row.line, { line: row.line, venueName: row.venueName, outcome: 'new', initialStatus: status, ...(warnings.length ? { warnings } : {}) })
      continue
    }
    const fields = PARTNER_IMPORT_MESH_FIELDS
      .map(([field]) => field)
      .filter(field => {
        const next = effective[field]
        if (next === null || next === undefined || next === '') return false
        const current = field === 'email' ? match.email?.toLowerCase() ?? null : match[field]
        return !sameValue(current, next)
      })
    if (fields.length === 0) {
      byLine.set(row.line, { line: row.line, venueName: row.venueName, outcome: 'unchanged', partnerId: match.id, ...(warnings.length ? { warnings } : {}) })
    } else {
      plan.updates.push({ line: row.line, partnerId: match.id, row: effective, fields })
      byLine.set(row.line, { line: row.line, venueName: row.venueName, outcome: 'update', partnerId: match.id, changes: fields.map(field => MESH_FIELD_LABELS[field]), ...(warnings.length ? { warnings } : {}) })
    }
  }
  for (const [line, reason] of ambiguous) {
    const row = candidates.find(candidate => candidate.line === line)!
    byLine.set(line, { line, venueName: row.venueName, outcome: 'ambiguous', reason })
  }

  plan.lines = Array.from(byLine.values()).sort((a, b) => a.line - b.line)
  for (const line of plan.lines) plan.totals[line.outcome] += 1
  plan.totals.lines = plan.lines.length
  return plan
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
