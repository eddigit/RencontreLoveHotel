import { sql } from '@/lib/db'
import { requireCurrentUser } from '@/lib/server-auth'
import { parseReport, reportKeyPrefix, type PartnerReport } from '@/lib/partner-report'
import {
  AMBIANCE_LABELS,
  PARTNER_AMBIANCES,
  PARTNER_VENUE_TYPES,
  VENUE_TYPE_LABELS,
  isValidPartnerSlug,
  safeExternalUrl,
  safePhotoUrl,
  type PartnerAmbiance,
  type PartnerVenueType
} from '@/lib/partners'

// Member pages « Nos partenaires » (/partenaires, /partenaires/[slug]).
// Server only (database access): imported by server components, never by
// client components.
//
// Read by signed-in members only. Every query below names its columns: the
// partner's e-mail, phone, notes, status, owner, prospecting follow-up,
// interaction history and contact opposition are never selected here.
// A partner is shown only when its venue is published and it has a public
// slug; an offer only when it is active and today (Paris) is within its dates.

export type ShowcaseOffer = {
  title: string
  description: string | null
  promoCode: string | null
  validFrom: string | null
  validUntil: string | null
}

export type ShowcaseCard = {
  slug: string
  name: string
  category: string
  headline: string | null
  coverPhotoUrl: string | null
  arrondissement: number | null
  city: string | null
  featured: boolean
  dealTitle: string | null
}

export type ShowcaseDetail = {
  report: PartnerReport | null
  slug: string
  name: string
  category: string
  headline: string | null
  description: string | null
  address: string | null
  arrondissement: number | null
  city: string | null
  openingHours: string | null
  ambiance: PartnerAmbiance
  ambianceLabel: string
  coverPhotoUrl: string | null
  photoUrls: string[]
  contactUrl: string | null
  offers: ShowcaseOffer[]
}

const PARIS_TODAY = "(CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Paris')::date"

/** The condition that makes a partner visible to members. */
export const SHOWCASE_VISIBLE = "v.status = 'published' AND p.public_slug IS NOT NULL"

/** The condition that makes an offer visible to members. */
export const SHOWCASE_OFFER_VISIBLE = `o.status = 'active'
  AND (o.valid_from IS NULL OR o.valid_from <= ${PARIS_TODAY})
  AND (o.valid_until IS NULL OR o.valid_until >= ${PARIS_TODAY})`

const OFFER_ORDER = 'o.valid_until ASC NULLS LAST, o.created_at DESC'

export const SHOWCASE_LIST_SQL = `
  SELECT p.public_slug, p.venue_name, p.venue_type, p.category, p.arrondissement, p.city,
         p.featured, p.featured_rank,
         v.headline, v.cover_photo_url, v.photo_urls,
         deal.title AS deal_title
  FROM partners p
  JOIN partner_venues v ON v.partner_id = p.id
  LEFT JOIN LATERAL (
    SELECT o.title FROM partner_offers o
    WHERE o.partner_id = p.id AND ${SHOWCASE_OFFER_VISIBLE}
    ORDER BY ${OFFER_ORDER}
    LIMIT 1
  ) deal ON TRUE
  WHERE ${SHOWCASE_VISIBLE}
  ORDER BY p.featured DESC, p.featured_rank ASC NULLS LAST, lower(p.venue_name) ASC
`

export const SHOWCASE_DETAIL_SQL = `
  SELECT p.id, p.public_slug, p.venue_name, p.venue_type, p.category, p.arrondissement, p.city,
         p.website, p.contact_form_url,
         COALESCE(NULLIF(v.address, ''), p.address) AS address,
         v.headline, v.description, v.opening_hours, v.ambiance, v.photo_urls, v.cover_photo_url,
         film.value AS channel_report
  FROM partners p
  JOIN partner_venues v ON v.partner_id = p.id
  LEFT JOIN options film ON film.name = '${reportKeyPrefix}' || p.id::text
  WHERE p.public_slug = $1 AND ${SHOWCASE_VISIBLE}
`

export const SHOWCASE_OFFERS_SQL = `
  SELECT o.title, o.description, o.promo_code,
         to_char(o.valid_from, 'YYYY-MM-DD') AS valid_from, to_char(o.valid_until, 'YYYY-MM-DD') AS valid_until
  FROM partner_offers o
  WHERE o.partner_id = $1 AND ${SHOWCASE_OFFER_VISIBLE}
  ORDER BY ${OFFER_ORDER}
`

const str = (value: unknown) => value === null || value === undefined || value === '' ? null : String(value)
const num = (value: unknown) => value === null || value === undefined || value === '' || Number.isNaN(Number(value)) ? null : Number(value)

function categoryOf (row: any): string {
  const custom = str(row.category)
  if (custom) return custom
  const type = PARTNER_VENUE_TYPES.includes(row.venue_type) ? row.venue_type as PartnerVenueType : 'other'
  return VENUE_TYPE_LABELS[type]
}

function photos (value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const result: string[] = []
  for (const entry of value) {
    const url = safePhotoUrl(entry)
    if (url && !result.includes(url)) result.push(url)
  }
  return result
}

function mapCard (row: any): ShowcaseCard {
  return {
    slug: String(row.public_slug),
    name: String(row.venue_name ?? ''),
    category: categoryOf(row),
    headline: str(row.headline),
    // The gallery's first photo stands in when no cover is set.
    coverPhotoUrl: safePhotoUrl(row.cover_photo_url) ?? photos(row.photo_urls)[0] ?? null,
    arrondissement: num(row.arrondissement),
    city: str(row.city),
    featured: row.featured === true,
    dealTitle: str(row.deal_title)
  }
}

export async function listShowcasePartners (): Promise<{ featured: ShowcaseCard[]; others: ShowcaseCard[] }> {
  await requireCurrentUser()
  const rows = await sql.query<any[]>(SHOWCASE_LIST_SQL)
  const cards = rows.filter(row => isValidPartnerSlug(row.public_slug)).map(mapCard)
  return {
    featured: cards.filter(card => card.featured),
    others: cards.filter(card => !card.featured)
  }
}

export async function getShowcasePartner (slug: string): Promise<ShowcaseDetail | null> {
  await requireCurrentUser()
  if (!isValidPartnerSlug(slug)) return null
  const rows = await sql.query<any[]>(SHOWCASE_DETAIL_SQL, [slug])
  const row = rows[0]
  if (!row) return null
  const offerRows = await sql.query<any[]>(SHOWCASE_OFFERS_SQL, [row.id])
  const ambiance = PARTNER_AMBIANCES.includes(row.ambiance) ? row.ambiance as PartnerAmbiance : 'both'
  return {
    slug: String(row.public_slug),
    name: String(row.venue_name ?? ''),
    category: categoryOf(row),
    headline: str(row.headline),
    description: str(row.description),
    report: parseReport(row.channel_report),
    address: str(row.address),
    arrondissement: num(row.arrondissement),
    city: str(row.city),
    openingHours: str(row.opening_hours),
    ambiance,
    ambianceLabel: AMBIANCE_LABELS[ambiance],
    coverPhotoUrl: safePhotoUrl(row.cover_photo_url),
    photoUrls: photos(row.photo_urls),
    contactUrl: safeExternalUrl(row.contact_form_url) ?? safeExternalUrl(row.website),
    offers: offerRows.map(offer => ({
      title: String(offer.title ?? ''),
      description: str(offer.description),
      promoCode: str(offer.promo_code),
      validFrom: str(offer.valid_from),
      validUntil: str(offer.valid_until)
    }))
  }
}
