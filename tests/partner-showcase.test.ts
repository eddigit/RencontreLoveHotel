import { readFileSync } from 'fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const requireCurrentUserMock = vi.hoisted(() => vi.fn())
const requireAdminMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/db', () => ({ sql: { query: vi.fn() } }))
vi.mock('@/lib/server-auth', () => ({ requireCurrentUser: requireCurrentUserMock, requireAdmin: requireAdminMock }))

import { getShowcasePartner, listShowcasePartners, SHOWCASE_DETAIL_SQL, SHOWCASE_LIST_SQL, SHOWCASE_OFFERS_SQL } from '@/lib/partner-showcase'
import { updatePartnerShowcase } from '@/actions/partner-actions'
import {
  isOfferVisibleToMembers,
  isValidPartnerSlug,
  normalizePartnerName,
  parisDate,
  safePhotoUrl,
  slugifyPartnerName,
  validateShowcaseInput
} from '@/lib/partners'
import { isProtectedPagePath, isPublicPath, requiresVerifiedEmail } from '@/lib/route-access'
import { sql } from '@/lib/db'
import { FIRST_PARTNERS, WRITE_SQL, normalizeLabel as seedNormalize, planFirstPartners } from '../scripts/seed-first-partners.mjs'

const query = sql.query as any
const MEMBER = '99999999-9999-4999-8999-999999999999'
const PARTNER = '11111111-1111-4111-8111-111111111111'

const PRIVATE_COLUMNS = [
  'email', 'phone', 'notes', 'status', 'owner', 'contact_name', 'contact_role', 'contact_opposed',
  'next_action', 'next_follow_up_on', 'last_contacted_at', 'last_contact_channel', 'meeting_on', 'meeting_report',
  'loss_reason', 'agreement_on', 'agreement_formula', 'partner_referent', 'review_on', 'priority', 'scope',
  'source_url', 'source_level', 'source_note', 'import_key', 'possible_offers', 'created_by', 'partner_interactions',
  'partner_email_log', 'partner_email_optouts'
]

/** The column list between SELECT and the first FROM. */
function selectList (text: string) {
  const match = /SELECT([\s\S]*?)\bFROM\b/i.exec(text)
  return match ? match[1] : ''
}

const listRow = (overrides: Record<string, unknown> = {}) => ({
  public_slug: 'love-hotel-chatelet', venue_name: 'Love Hôtel Paris Châtelet', venue_type: 'hotel', category: null,
  arrondissement: 1, city: 'Paris', featured: false, featured_rank: null, headline: 'Des chambres à thème',
  cover_photo_url: null, photo_urls: [], deal_title: null, ...overrides
})

beforeEach(() => {
  query.mockReset(); query.mockResolvedValue([])
  requireCurrentUserMock.mockReset(); requireCurrentUserMock.mockResolvedValue({ id: MEMBER, role: 'user' })
  requireAdminMock.mockReset(); requireAdminMock.mockResolvedValue({ id: MEMBER, role: 'admin' })
})

describe('member showcase access', () => {
  it('requires a signed-in member before any query', async () => {
    requireCurrentUserMock.mockRejectedValue(new Error('Authentification requise'))
    await expect(listShowcasePartners()).rejects.toThrow('Authentification')
    await expect(getShowcasePartner('love-hotel-chatelet')).rejects.toThrow('Authentification')
    expect(query).not.toHaveBeenCalled()
  })

  it('pages check the session and 404 on unknown or invalid slugs', () => {
    const list = readFileSync('app/partenaires/page.tsx', 'utf8')
    const detail = readFileSync('app/partenaires/[slug]/page.tsx', 'utf8')
    for (const source of [list, detail]) {
      expect(source).toContain("redirect('/login')")
      expect(source).not.toMatch(/['"]use client['"]/)
    }
    expect(detail).toContain('notFound()')
    expect(detail).toContain('isValidPartnerSlug(slug)')
    expect(readFileSync('lib/partner-showcase.ts', 'utf8')).toContain('await requireCurrentUser()')
  })

  it('does not query the database for a non-slug id', async () => {
    expect(await getShowcasePartner(PARTNER)).toBeNull()
    expect(await getShowcasePartner('../admin')).toBeNull()
    expect(await getShowcasePartner('ne-plus-contacter')).toBeNull()
    expect(query).not.toHaveBeenCalled()
  })

  it('returns null for an unknown or unpublished slug', async () => {
    query.mockResolvedValueOnce([])
    expect(await getShowcasePartner('inconnu')).toBeNull()
    expect(query).toHaveBeenCalledTimes(1)
    expect(query.mock.calls[0][1]).toEqual(['inconnu'])
  })
})

describe('member showcase queries', () => {
  it('select no private column', () => {
    for (const text of [SHOWCASE_LIST_SQL, SHOWCASE_DETAIL_SQL, SHOWCASE_OFFERS_SQL]) {
      const columns = selectList(text)
      expect(columns).not.toMatch(/\*/)
      for (const column of PRIVATE_COLUMNS) {
        expect(columns, column).not.toMatch(new RegExp(`\\b[a-z]\\.${column}\\b`))
      }
    }
    const all = [SHOWCASE_LIST_SQL, SHOWCASE_DETAIL_SQL, SHOWCASE_OFFERS_SQL].join('\n')
    for (const table of ['partner_interactions', 'partner_email_log', 'partner_email_optouts']) expect(all).not.toContain(table)
    for (const column of ['p.email', 'p.phone', 'p.notes', 'p.status', 'p.owner', 'p.contact_opposed', 'p.next_action', 'p.meeting_report']) {
      expect(all).not.toContain(column)
    }
  })

  it('show only published venues with a slug and active in-date offers (Paris date)', () => {
    for (const text of [SHOWCASE_LIST_SQL, SHOWCASE_DETAIL_SQL]) {
      expect(text).toContain("v.status = 'published'")
      expect(text).toContain('p.public_slug IS NOT NULL')
    }
    for (const text of [SHOWCASE_LIST_SQL, SHOWCASE_OFFERS_SQL]) {
      expect(text).toContain("o.status = 'active'")
      expect(text).toContain("(o.valid_from IS NULL OR o.valid_from <= (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Paris')::date)")
      expect(text).toContain("(o.valid_until IS NULL OR o.valid_until >= (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Paris')::date)")
    }
  })

  it('orders featured partners by rank, then the others by name', async () => {
    expect(SHOWCASE_LIST_SQL).toContain('ORDER BY p.featured DESC, p.featured_rank ASC NULLS LAST, lower(p.venue_name) ASC')
    query.mockResolvedValueOnce([
      listRow({ public_slug: 'love-hotel-chatelet', featured: true, featured_rank: 1, deal_title: '-15 % sur la suite' }),
      listRow({ public_slug: 'love-hotel-pigalle', venue_name: 'Love Hôtel Paris Pigalle', featured: true, featured_rank: 2 }),
      listRow({ public_slug: 'autre-lieu', venue_name: 'Autre lieu', venue_type: 'bar', category: 'Bar à cocktails', featured: false })
    ])
    const { featured, others } = await listShowcasePartners()
    expect(featured.map(card => card.slug)).toEqual(['love-hotel-chatelet', 'love-hotel-pigalle'])
    expect(featured[0].dealTitle).toBe('-15 % sur la suite')
    expect(featured[0].category).toBe('Hôtel')
    expect(others.map(card => card.slug)).toEqual(['autre-lieu'])
    expect(others[0].category).toBe('Bar à cocktails')
    expect(Object.keys(featured[0]).sort()).toEqual(['arrondissement', 'category', 'city', 'coverPhotoUrl', 'dealTitle', 'featured', 'headline', 'name', 'slug'])
  })

  it('keeps only https photos and maps the detail to public fields', async () => {
    query
      .mockResolvedValueOnce([{
        id: PARTNER, public_slug: 'divine-alcove', venue_name: 'Divine Alcôve', venue_type: 'other', category: 'Love room',
        arrondissement: 11, city: 'Paris', website: 'javascript:alert(1)', contact_form_url: 'https://divine.example/contact',
        address: '1 rue Exemple', headline: null, description: 'Un lieu', opening_hours: '19h–2h', ambiance: 'duo',
        photo_urls: ['https://cdn.example/a.jpg', 'http://cdn.example/b.jpg', 'not a url'], cover_photo_url: 'http://cdn.example/cover.jpg'
      }])
      .mockResolvedValueOnce([{ title: 'Coupe offerte', description: null, promo_code: 'JOUG10', valid_from: null, valid_until: '2026-12-31' }])
    const detail = await getShowcasePartner('divine-alcove')
    expect(detail).not.toBeNull()
    expect(detail!.coverPhotoUrl).toBeNull()
    expect(detail!.photoUrls).toEqual(['https://cdn.example/a.jpg'])
    expect(detail!.contactUrl).toBe('https://divine.example/contact')
    expect(detail!.offers).toEqual([{ title: 'Coupe offerte', description: null, promoCode: 'JOUG10', validFrom: null, validUntil: '2026-12-31' }])
    expect(detail).not.toHaveProperty('id')
    expect(query.mock.calls[1][1]).toEqual([PARTNER])
  })

  it('matches the in-date rule in the admin preview', () => {
    const today = '2026-11-28'
    expect(isOfferVisibleToMembers({ status: 'active', validFrom: null, validUntil: null }, today)).toBe(true)
    expect(isOfferVisibleToMembers({ status: 'active', validFrom: '2026-11-28', validUntil: '2026-11-28' }, today)).toBe(true)
    expect(isOfferVisibleToMembers({ status: 'active', validFrom: '2026-11-29', validUntil: null }, today)).toBe(false)
    expect(isOfferVisibleToMembers({ status: 'active', validFrom: null, validUntil: '2026-11-27' }, today)).toBe(false)
    expect(isOfferVisibleToMembers({ status: 'draft', validFrom: null, validUntil: null }, today)).toBe(false)
    expect(isOfferVisibleToMembers({ status: 'ended', validFrom: null, validUntil: null }, today)).toBe(false)
    // 23:30 UTC on 30 November is already 1 December in Paris.
    expect(parisDate(new Date('2026-11-30T23:30:00Z'))).toBe('2026-12-01')
  })
})

describe('showcase settings (back office)', () => {
  it('suggests lowercase ascii-hyphen slugs and validates them', () => {
    expect(slugifyPartnerName('Love Hôtel Châtelet')).toBe('love-hotel-chatelet')
    expect(slugifyPartnerName('Sweet Paradise / My Sweet Fantasy')).toBe('sweet-paradise-my-sweet-fantasy')
    expect(slugifyPartnerName('Divine Alcôve')).toBe('divine-alcove')
    expect(isValidPartnerSlug('divine-alcove')).toBe(true)
    for (const bad of [PARTNER, '', 'a', 'Divine', 'divine--alcove', '-divine', 'divine_alcove', 'divine alcove', 'ne-plus-contacter', 'x'.repeat(81)]) {
      expect(isValidPartnerSlug(bad), bad).toBe(false)
    }
  })

  it('validates the showcase form', () => {
    expect(validateShowcaseInput({ featured: 'on', featuredRank: '2', publicSlug: 'Love-Hotel-Pigalle', headline: '  Une   ligne ', coverPhotoUrl: 'https://cdn.example/c.jpg' }))
      .toEqual({ ok: true, value: { featured: true, featuredRank: 2, publicSlug: 'love-hotel-pigalle', headline: 'Une ligne', coverPhotoUrl: 'https://cdn.example/c.jpg' } })
    expect(validateShowcaseInput({ featuredRank: '3', publicSlug: 'x-y' })).toMatchObject({ ok: true, value: { featured: false, featuredRank: null } })
    expect(validateShowcaseInput({ featured: 'on', publicSlug: '' }).ok).toBe(false)
    expect(validateShowcaseInput({ featured: 'on', featuredRank: '0', publicSlug: 'x-y' }).ok).toBe(false)
    expect(validateShowcaseInput({ featured: 'on', featuredRank: '1.5', publicSlug: 'x-y' }).ok).toBe(false)
    expect(validateShowcaseInput({ publicSlug: 'été' }).ok).toBe(false)
    expect(validateShowcaseInput({ publicSlug: 'ne-plus-contacter' })).toEqual({ ok: false, error: 'Cette adresse publique est réservée.' })
    expect(validateShowcaseInput({ coverPhotoUrl: 'http://cdn.example/c.jpg' }).ok).toBe(false)
    expect(validateShowcaseInput({ coverPhotoUrl: 'javascript:alert(1)' }).ok).toBe(false)
    expect(safePhotoUrl('javascript:alert(1)')).toBeNull()
  })

  it('saves only showcase columns, keeps the venue status, and reports a duplicate slug', async () => {
    query
      .mockResolvedValueOnce([{ featured: true, featured_rank: 1, public_slug: 'divine-alcove' }])
      .mockResolvedValueOnce([{ headline: 'Accroche', cover_photo_url: null }])
    const result = await updatePartnerShowcase(PARTNER, { featured: 'on', featuredRank: '1', publicSlug: 'divine-alcove', headline: 'Accroche' })
    expect(result).toEqual({ ok: true, value: { featured: true, featuredRank: 1, publicSlug: 'divine-alcove', headline: 'Accroche', coverPhotoUrl: null } })
    const [partnerSql, venueSql] = query.mock.calls.map(([text]: [string]) => text)
    expect(partnerSql).toMatch(/SET featured = \$2, featured_rank = \$3, public_slug = \$4, updated_at/)
    for (const column of ['status', 'owner', 'email', 'next_action', 'contact_opposed']) expect(partnerSql).not.toMatch(new RegExp(`\\b${column}\\s*=`))
    expect(venueSql).toContain('INSERT INTO partner_venues (partner_id, headline, cover_photo_url)')
    expect(venueSql).not.toMatch(/\bstatus\b/)

    query.mockReset()
    query.mockRejectedValueOnce(Object.assign(new Error('duplicate'), { code: '23505' }))
    expect(await updatePartnerShowcase(PARTNER, { publicSlug: 'divine-alcove' }))
      .toEqual({ ok: false, error: 'Cette adresse publique est déjà utilisée par un autre partenaire.' })
  })

  it('declares the migration columns and the unique slug index', () => {
    const migration = readFileSync('migrations/20261130b_partner_showcase.sql', 'utf8')
    for (const column of ['featured BOOLEAN NOT NULL DEFAULT FALSE', 'featured_rank SMALLINT', 'public_slug TEXT', 'headline TEXT', 'cover_photo_url TEXT']) {
      expect(migration).toContain(`ADD COLUMN IF NOT EXISTS ${column}`)
    }
    expect(migration).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS \w+\s+ON partners \(public_slug\) WHERE public_slug IS NOT NULL/)
    expect(migration).not.toMatch(/DROP|DELETE|UPDATE\s/i)
  })
})

describe('route access for /partenaires', () => {
  it('protects the member pages', () => {
    expect(isProtectedPagePath('/partenaires')).toBe(true)
    expect(isProtectedPagePath('/partenaires/')).toBe(true)
    expect(isProtectedPagePath('/partenaires/love-hotel-chatelet')).toBe(true)
    expect(isPublicPath('/partenaires')).toBe(false)
    expect(isPublicPath('/partenaires/love-hotel-chatelet')).toBe(false)
    expect(requiresVerifiedEmail('/partenaires/divine-alcove')).toBe(true)
  })

  it('keeps the e-mail opt-out page public', () => {
    for (const path of ['/partenaires/ne-plus-contacter', '/partenaires/ne-plus-contacter/']) {
      expect(isPublicPath(path), path).toBe(true)
      expect(isProtectedPagePath(path), path).toBe(false)
      expect(requiresVerifiedEmail(path), path).toBe(false)
    }
    expect(isProtectedPagePath('/partenaires/ne-plus-contacter/autre')).toBe(true)
  })

  it('adds Partenaires to the member navigation, not the bottom tab bar', () => {
    const shell = readFileSync('components/site-shell.tsx', 'utf8')
    expect(shell).toContain("{ href: '/partenaires', label: 'Partenaires', icon: Gem }")
    expect(readFileSync('components/mobile-tab-bar.tsx', 'utf8')).not.toContain('/partenaires')
  })
})

describe('first partners seed script', () => {
  const source = readFileSync('scripts/seed-first-partners.mjs', 'utf8')

  it('is read-only unless --apply is given', () => {
    expect(source).toContain("process.argv.includes('--apply')")
    expect(source).toContain("apply ? 'BEGIN' : 'BEGIN READ ONLY'")
    expect(source).toMatch(/if \(!apply\) throw new Error/)
    // Every INSERT/UPDATE goes through the guarded `write` helper.
    const writes = source.match(/await (?:client\.query|write)\(WRITE_SQL\.\w+/g) ?? []
    expect(writes.length).toBe(3)
    expect(writes.every((call: string) => call.startsWith('await write('))).toBe(true)
    expect(source).not.toMatch(/client\.query\(\s*`\s*(INSERT|UPDATE|DELETE)/i)
  })

  it('never writes status, owner, prospecting fields, nor publishes or invents content', () => {
    const statements = Object.values(WRITE_SQL as Record<string, string>).join('\n')
    for (const column of ['owner', 'email', 'phone', 'notes', 'next_action', 'next_follow_up_on', 'meeting_on', 'contact_opposed', 'priority', 'scope', 'loss_reason', 'agreement_on', 'description', 'photo_urls', 'cover_photo_url', 'headline', 'partner_offers', 'promo_code']) {
      expect(statements, column).not.toMatch(new RegExp(`\\b${column}\\b`))
    }
    expect(statements).not.toMatch(/\bstatus\s*=/)
    expect(statements).not.toContain("'published'")
    expect(WRITE_SQL.createDraftVenue).toContain("'draft'")
    expect(WRITE_SQL.createDraftVenue).toContain('DO NOTHING')
  })

  it('uses the same name normalization as the import', () => {
    for (const name of ['Love Hôtel Paris Châtelet', 'Sweet Paradise / My Sweet Fantasy', 'Divine Alcôve', 'Cœur  & Âme']) {
      expect(seedNormalize(name)).toBe(normalizePartnerName(name))
    }
  })

  it('plans the five in order, idempotently', () => {
    expect(FIRST_PARTNERS.map((p: any) => [p.rank, p.slug])).toEqual([
      [1, 'love-hotel-chatelet'], [2, 'love-hotel-pigalle'], [3, 'sweet-paradise'], [4, 'conciergerie-joug'], [5, 'divine-alcove']
    ])
    const rows = [
      { id: 'a', venue_name: 'Love Hôtel Paris Châtelet', import_key: 'love hotel paris chatelet|75001', featured: false, featured_rank: null, public_slug: null, has_venue: false },
      { id: 'b', venue_name: 'Love Hotel Paris Pigalle', import_key: 'love hotel paris pigalle|75009', featured: true, featured_rank: 2, public_slug: 'love-hotel-pigalle', has_venue: true },
      { id: 'c', venue_name: 'Sweet Paradise / My Sweet Fantasy', import_key: 'sweet paradise my sweet fantasy|75002', featured: false, featured_rank: null, public_slug: null, has_venue: true }
    ]
    const plan = planFirstPartners(rows)
    expect(plan.map((step: any) => step.actions)).toEqual([
      ['set_showcase', 'create_draft_venue'],
      [],
      ['set_showcase'],
      ['create_partner', 'set_showcase', 'create_draft_venue'],
      []
    ])
    expect(plan[4].warning).toContain('introuvable')
    expect(plan.find((step: any) => step.slug === 'conciergerie-joug')?.warning).toBeNull()
  })

  it('skips ambiguous names and slugs already taken', () => {
    const plan = planFirstPartners([
      { id: 'a', venue_name: 'Divine Alcôve', import_key: 'divine alcove|75011', public_slug: null, has_venue: false },
      { id: 'b', venue_name: 'Divine Alcove', import_key: 'divine alcove|75012', public_slug: null, has_venue: false },
      { id: 'c', venue_name: 'Autre', import_key: null, public_slug: 'love-hotel-chatelet', has_venue: false },
      { id: 'd', venue_name: 'Love Hôtel Paris Châtelet', import_key: null, public_slug: null, has_venue: false }
    ])
    expect(plan[0].warning).toContain('déjà prise')
    expect(plan[4].warning).toContain('2 fiches')
    expect(plan[0].actions).toEqual([])
  })
})
