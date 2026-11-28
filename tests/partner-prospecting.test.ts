import { readFileSync } from 'fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const requireAdminMock = vi.hoisted(() => vi.fn())
const sendMailMock = vi.hoisted(() => vi.fn())
const createTransportMock = vi.hoisted(() => vi.fn(() => ({ sendMail: sendMailMock })))

vi.mock('@/lib/db', () => ({ sql: { query: vi.fn() } }))
vi.mock('@/lib/server-auth', () => ({ requireAdmin: requireAdminMock }))
vi.mock('nodemailer', () => ({ default: { createTransport: createTransportMock } }))

import {
  addPartnerInteraction,
  applyPartnerImport,
  getPartnerOverview,
  listPartners,
  previewPartnerImport,
  sendPartnerEmailToSelection,
  setPartnerContactOpposed
} from '@/actions/partner-actions'
import {
  DEFAULT_PARTNER_TEMPLATES,
  PARTNER_IMPORT_UPDATABLE_COLUMNS,
  PARTNER_STATUSES,
  PARTNER_STATUS_LABELS,
  arrondissementFromPostalCode,
  brandGroupFor,
  categoryToVenueType,
  initialStatusForScope,
  mapProspectHeaders,
  normalizePartnerName,
  parseCsv,
  parseFrenchDate,
  parseProspectCsv,
  partnerImportKey,
  planPartnerImport,
  validateInteractionInput,
  validatePartnerInput,
  type PartnerImportExisting
} from '@/lib/partners'
import { declaredSchema } from '../scripts/check-migrations.mjs'
import { sql } from '@/lib/db'

const query = sql.query as any
const ADMIN = '99999999-9999-4999-8999-999999999999'
const PARTNER = '11111111-1111-4111-8111-111111111111'
const PARTNER_2 = '22222222-2222-4222-8222-222222222222'

// Invented fixtures only: the real prospect file stays outside the repository.
const HEADER = ['Établissement', 'Catégorie', 'Adresse', 'Code postal', 'Téléphone public', 'E-mail public', 'Contact à demander', 'Périmètre', 'Niveau de source', 'Vérifié le', 'Source principale', 'Note / angle proposé']
const q = (value: string) => `"${value.replace(/"/g, '""')}"`
const csvLine = (values: string[]) => values.map(q).join(';')
type Fixture = Partial<Record<'name' | 'category' | 'address' | 'postal' | 'phone' | 'email' | 'role' | 'scope' | 'level' | 'verified' | 'source' | 'note', string>>
const fixture = (f: Fixture) => csvLine([
  f.name ?? 'Lieu Test', f.category ?? 'Club libertin', f.address ?? '1 rue de l’Essai', f.postal ?? '75001',
  f.phone ?? '+33 1 00 00 00 01', f.email ?? '', f.role ?? 'Équipe du club', f.scope ?? 'Cœur de cible',
  f.level ?? 'Site officiel', f.verified ?? '01/11/2026', f.source ?? 'https://exemple.test/contact', f.note ?? ''
])
const csvOf = (...rows: Fixture[]) => [csvLine(HEADER), ...rows.map(fixture)].join('\r\n')

const dbRow = (overrides: Record<string, unknown> = {}) => ({
  id: PARTNER, venue_name: 'Lieu Test', venue_type: 'club', contact_name: null, email: null, phone: null, city: 'Paris',
  website: null, notes: null, status: 'to_contact', last_contacted_at: null, next_follow_up_on: null,
  created_at: '2026-11-20T10:00:00Z', updated_at: '2026-11-20T10:00:00Z', opted_out: false,
  category: null, subcategory: null, brand_group: null, site_label: null, address: null, postal_code: null, arrondissement: null,
  district: null, contact_form_url: null, contact_role: null, source_url: null, source_level: null, verified_on: null,
  scope: null, priority: null, possible_offers: [], source_note: null, import_key: null, owner: null, last_contact_channel: null,
  next_action: null, meeting_on: null, meeting_report: null, loss_reason: null, contact_opposed: false, agreement_on: null,
  agreement_formula: null, partner_referent: null, review_on: null,
  ...overrides
})

/** The database row an import would have written for a fixture line. */
function importedRow (csv: string, line: number, overrides: Record<string, unknown> = {}) {
  const row = parseProspectCsv(csv).rows.find(r => r.line === line)!
  return dbRow({
    venue_name: row.venueName, venue_type: row.venueType, category: row.category, brand_group: row.brandGroup, site_label: row.siteLabel,
    address: row.address, postal_code: row.postalCode, arrondissement: row.arrondissement, phone: row.phone, email: row.email,
    contact_role: row.contactRole, scope: row.scope, source_level: row.sourceLevel, verified_on: row.verifiedOn, source_url: row.sourceUrl,
    source_note: row.sourceNote, import_key: row.importKey, ...overrides
  })
}

function mockDatabase (existing: any[]) {
  query.mockImplementation(async (text: string) => {
    if (/FROM partners p\s*$/.test(text.trim())) return existing
    if (text.includes('INSERT INTO partners')) return [{ id: PARTNER_2 }]
    return []
  })
}
const callsMatching = (fragment: string) => query.mock.calls.filter(([text]: [string]) => text.includes(fragment))

beforeEach(() => {
  query.mockReset(); query.mockResolvedValue([])
  sendMailMock.mockReset(); sendMailMock.mockResolvedValue({ messageId: 'x' })
  requireAdminMock.mockReset(); requireAdminMock.mockResolvedValue({ id: ADMIN, role: 'admin' })
  process.env.PARTNER_SMTP_USER = 'jougworld@gmail.com'
  process.env.PARTNER_SMTP_PASS = 'app-password'
  process.env.NEXTAUTH_SECRET = 'test-secret'
  process.env.NEXTAUTH_URL = 'https://joug.test/'
})

describe('CSV reading', () => {
  it('reads quoted fields with doubled quotes, separators and line breaks inside, a BOM and CRLF', () => {
    const input = '﻿"a";"b ""c""";"d;e"\r\n"multi\r\nligne";;"fin"\r\n\r\nnu;  ;x\r\n'
    expect(parseCsv(input)).toEqual({
      error: null,
      records: [
        { line: 1, fields: ['a', 'b "c"', 'd;e'] },
        { line: 2, fields: ['multi\nligne', '', 'fin'] },
        { line: 5, fields: ['nu', '  ', 'x'] }
      ]
    })
  })

  it('keeps empty quoted fields and reports an unclosed quote', () => {
    expect(parseCsv('"";"";""').records).toEqual([{ line: 1, fields: ['', '', ''] }])
    expect(parseCsv('"a";"b').error).toMatch(/Guillemet non refermé/)
  })

  it('maps the French headers of the prospect file', () => {
    const { columns, error, ignored } = mapProspectHeaders([...HEADER, 'Colonne libre'])
    expect(error).toBeNull()
    expect(columns).toEqual(['venueName', 'category', 'address', 'postalCode', 'phone', 'email', 'contactRole', 'scope', 'sourceLevel', 'verifiedOn', 'sourceUrl', 'sourceNote', null])
    expect(ignored).toEqual(['Colonne libre'])
    expect(mapProspectHeaders(['Nom commercial', 'Adresse']).error).toMatch(/Établissement/)
    expect(mapProspectHeaders(['Établissement', 'Etablissement']).error).toMatch(/double/)
  })

  it('reads dd/mm/yyyy dates and rejects impossible ones', () => {
    expect(parseFrenchDate('28/11/2026')).toBe('2026-11-28')
    expect(parseFrenchDate('1/2/2026')).toBe('2026-02-01')
    expect(parseFrenchDate('2026-11-28')).toBe('2026-11-28')
    expect(parseFrenchDate('')).toBeNull()
    expect(parseFrenchDate('31/02/2026')).toBeUndefined()
    expect(parseFrenchDate('demain')).toBeUndefined()
  })
})

describe('identity and derived fields', () => {
  it('normalizes the name: case, accents, punctuation and spaces', () => {
    expect(normalizePartnerName('  L’Éclat   du  Cœur & Co. ')).toBe('l eclat du coeur co')
    expect(normalizePartnerName("L'eclat du coeur - co")).toBe('l eclat du coeur co')
    expect(partnerImportKey('Le Bar Doré', '75003')).toBe('le bar dore|75003')
    expect(partnerImportKey('Le Bar Doré', null)).toBe('le bar dore|')
  })

  it('derives the arrondissement from a Paris postal code only', () => {
    expect(arrondissementFromPostalCode('75001')).toBe(1)
    expect(arrondissementFromPostalCode('75020')).toBe(20)
    expect(arrondissementFromPostalCode('75116')).toBe(16)
    expect(arrondissementFromPostalCode('75021')).toBeNull()
    expect(arrondissementFromPostalCode('92100')).toBeNull()
    expect(arrondissementFromPostalCode('')).toBeNull()
  })

  it('maps the category text to the closest venue type', () => {
    expect(categoryToVenueType('Club libertin')).toBe('club')
    expect(categoryToVenueType('Club et sauna libertins')).toBe('club')
    expect(categoryToVenueType('Sauna et club de rencontres')).toBe('sauna')
    expect(categoryToVenueType('Love room')).toBe('love_room')
    expect(categoryToVenueType('Hôtel pour couples')).toBe('hotel')
    expect(categoryToVenueType('Théâtre érotique')).toBe('theatre')
    expect(categoryToVenueType('Cabaret et salon')).toBe('theatre')
    expect(categoryToVenueType('Restaurant et bar libertins')).toBe('restaurant')
    expect(categoryToVenueType('Galerie')).toBe('other')
  })

  it('treats « Love Hôtel Paris … » names as sites of one group', () => {
    expect(brandGroupFor('Love Hôtel Paris Châtelet')).toEqual({ brandGroup: 'Love Hôtel', siteLabel: 'Châtelet' })
    expect(brandGroupFor('Love Hotel Paris Pigalle')).toEqual({ brandGroup: 'Love Hôtel', siteLabel: 'Pigalle' })
    expect(brandGroupFor('Le Love Hôtel Paris')).toBeNull()
  })

  it('sets the initial status from the scope', () => {
    expect(initialStatusForScope('core')).toBe('to_contact')
    expect(initialStatusForScope('to_confirm')).toBe('to_qualify')
    expect(initialStatusForScope('complementary')).toBe('to_qualify')
    expect(initialStatusForScope(null)).toBe('to_qualify')
  })

  it('keeps every field of a line, never invents coordinates and never promotes an e-mail from the note', () => {
    const csv = csvOf({ name: 'Le Bar Doré', postal: '75003', phone: '', email: '', note: 'Écrire à cache@bardore.test ; « angle » soirée' })
    const [row] = parseProspectCsv(csv).rows
    expect(row).toMatchObject({
      line: 2, venueName: 'Le Bar Doré', venueType: 'club', category: 'Club libertin', postalCode: '75003', arrondissement: 3,
      phone: null, email: null, scope: 'core', verifiedOn: '2026-11-01', sourceUrl: 'https://exemple.test/contact',
      sourceNote: 'Écrire à cache@bardore.test ; « angle » soirée', importKey: 'le bar dore|75003', brandGroup: null
    })
  })
})

describe('import preview', () => {
  const csv = csvOf(
    { name: 'Nouveau Club', postal: '75002', email: 'nouveau@club.test' },
    { name: 'Club Connu', postal: '75004', phone: '+33 1 99 99 99 99', email: 'connu@club.test' },
    { name: 'Club Stable', postal: '75005', email: 'stable@club.test', scope: 'Complémentaire' },
    { name: 'Nouveau club', postal: '75002' },
    { name: 'Homonyme', postal: '75010' },
    { name: 'Autre Nom', postal: '75011', email: 'pris@club.test' },
    { name: '', postal: '75012' },
    { name: 'Mauvaise Date', verified: '31/02/2026' },
    { name: 'Mauvais Périmètre', scope: 'Prioritaire' },
    { name: 'Love Hôtel Paris Châtelet', category: 'Love hôtel', postal: '75001', email: 'groupe@love.test' },
    { name: 'Love Hôtel Paris Pigalle', category: 'Love hôtel', postal: '75018', email: 'groupe@love.test' },
    { name: 'À Vérifier', postal: '', scope: 'À confirmer', phone: '' }
  )
  const existing: PartnerImportExisting[] = [
    { id: 'known', venueName: 'Club Connu', email: 'connu@club.test', postalCode: '75004', importKey: 'club connu|75004', phone: '+33 1 00 00 00 01', category: 'Club libertin', brandGroup: null, siteLabel: null, address: '1 rue de l’Essai', arrondissement: 4, contactRole: 'Équipe du club', scope: 'core', sourceLevel: 'Site officiel', verifiedOn: '2026-11-01', sourceUrl: 'https://exemple.test/contact', sourceNote: null },
    { id: 'stable', venueName: 'Club Stable', email: 'stable@club.test', postalCode: '75005', importKey: 'club stable|75005', phone: '+33 1 00 00 00 01', category: 'Club libertin', brandGroup: null, siteLabel: null, address: '1 rue de l’Essai', arrondissement: 5, contactRole: 'Équipe du club', scope: 'complementary', sourceLevel: 'Site officiel', verifiedOn: '2026-11-01', sourceUrl: 'https://exemple.test/contact', sourceNote: null },
    { id: 'homonym', venueName: 'HOMONYME', email: null, postalCode: '75015', importKey: 'homonyme|75015', phone: null, category: null, brandGroup: null, siteLabel: null, address: null, arrondissement: 15, contactRole: null, scope: null, sourceLevel: null, verifiedOn: null, sourceUrl: null, sourceNote: null },
    { id: 'owner', venueName: 'Propriétaire', email: 'pris@club.test', postalCode: null, importKey: null, phone: null, category: null, brandGroup: null, siteLabel: null, address: null, arrondissement: null, contactRole: null, scope: null, sourceLevel: null, verifiedOn: null, sourceUrl: null, sourceNote: null }
  ]

  it('classifies each line: new, update, unchanged, duplicate, ambiguous or error', () => {
    const plan = planPartnerImport(csv, existing)
    const byLine = Object.fromEntries(plan.lines.map(l => [l.line, l]))
    expect(byLine[2]).toMatchObject({ outcome: 'new', initialStatus: 'to_contact' })
    expect(byLine[3]).toMatchObject({ outcome: 'update', partnerId: 'known', changes: ['téléphone'] })
    expect(byLine[4]).toMatchObject({ outcome: 'unchanged', partnerId: 'stable' })
    expect(byLine[5]).toMatchObject({ outcome: 'duplicate_in_file', reason: 'Même établissement que la ligne 2.' })
    expect(byLine[6]).toMatchObject({ outcome: 'ambiguous' })
    expect(byLine[6].reason).toContain('75015')
    expect(byLine[7]).toMatchObject({ outcome: 'ambiguous' })
    expect(byLine[7].reason).toContain('Propriétaire')
    expect(byLine[8]).toMatchObject({ outcome: 'error', reason: 'Nom de l’établissement manquant.' })
    expect(byLine[9]).toMatchObject({ outcome: 'error' })
    expect(byLine[9].reason).toMatch(/Date de vérification invalide/)
    expect(byLine[10].reason).toMatch(/Périmètre inconnu/)
    expect(byLine[13]).toMatchObject({ outcome: 'new', initialStatus: 'to_qualify' })
    expect(plan.totals).toEqual({ new: 4, update: 1, unchanged: 1, duplicate_in_file: 1, ambiguous: 2, error: 3, lines: 12 })
    expect(plan.inserts.map(i => i.line)).toEqual([2, 11, 12, 13])
    expect(plan.updates).toEqual([expect.objectContaining({ partnerId: 'known', fields: ['phone'] })])
  })

  it('keeps the two Love Hôtel sites as two records of one group, even with a shared e-mail', () => {
    const plan = planPartnerImport(csv, existing)
    const sites = plan.inserts.filter(i => i.row.brandGroup === 'Love Hôtel')
    expect(sites.map(s => [s.row.siteLabel, s.row.postalCode, s.row.venueType])).toEqual([['Châtelet', '75001', 'hotel'], ['Pigalle', '75018', 'hotel']])
    expect(sites.map(s => s.row.email)).toEqual(['groupe@love.test', null])
    expect(plan.lines.find(l => l.line === 12)?.warnings?.[0]).toMatch(/même groupe/)
  })

  it('reports same name with another postal code and same e-mail under another name inside the file', () => {
    const plan = planPartnerImport(csvOf(
      { name: 'Le Double', postal: '75001' },
      { name: 'Le Double', postal: '75002' },
      { name: 'Alpha', postal: '75003', email: 'meme@test.test' },
      { name: 'Beta', postal: '75004', email: 'meme@test.test' }
    ), [])
    expect(plan.lines.map(l => l.outcome)).toEqual(['ambiguous', 'ambiguous', 'ambiguous', 'ambiguous'])
    expect(plan.inserts).toEqual([])
  })

  it('matches a record created by hand with the same name and postal code', () => {
    const plan = planPartnerImport(csvOf({ name: 'Club Manuel', postal: '75006' }), [
      { ...existing[2], id: 'manual', venueName: 'Club manuel', postalCode: '75006', importKey: null, arrondissement: null }
    ])
    expect(plan.updates[0]).toMatchObject({ partnerId: 'manual' })
    expect(plan.updates[0].fields).toContain('importKey')
  })

  it('never erases a stored value with an empty cell', () => {
    const plan = planPartnerImport(csvOf({ name: 'Club Stable', postal: '75005', email: '', phone: '', scope: 'Complémentaire' }), existing)
    expect(plan.lines[0].outcome).toBe('unchanged')
  })

  it('rejects a file without the name column or with no data', () => {
    expect(planPartnerImport('"Nom commercial";"Adresse"\n"X";"Y"', []).fatal).toMatch(/Établissement/)
    expect(planPartnerImport(csvLine(HEADER), []).fatal).toMatch(/Aucune ligne/)
  })

  it('previews without writing anything', async () => {
    mockDatabase([])
    const result = await previewPartnerImport(csvOf({ name: 'Nouveau Club' }))
    expect(result).toMatchObject({ ok: true, value: { totals: { new: 1 } } })
    expect(query.mock.calls.every(([text]: [string]) => /^\s*SELECT/.test(text))).toBe(true)
    expect(sendMailMock).not.toHaveBeenCalled()
  })
})

describe('import apply', () => {
  const csv = csvOf(
    { name: 'Club Cible', postal: '75002', email: 'cible@club.test', scope: 'Cœur de cible' },
    { name: 'Club Annexe', postal: '75009', scope: 'Complémentaire' },
    { name: 'Club Suivi', postal: '75004', phone: '+33 1 22 22 22 22', note: 'Nouvelle note du fichier' }
  )
  const followed = () => importedRow(csv, 4, {
    id: PARTNER, phone: '+33 1 00 00 00 00', source_note: 'Ancienne note', status: 'meeting_planned', owner: 'Claire',
    notes: 'Mes notes', next_action: 'Rappeler', meeting_on: '2026-12-02', contact_opposed: false, last_contacted_at: '2026-11-25T10:00:00Z'
  })

  it('creates new records with the initial status of their scope and sends nothing', async () => {
    mockDatabase([followed()])
    const result = await applyPartnerImport(csv)
    expect(result).toMatchObject({ ok: true, value: { totals: { new: 2, update: 1, unchanged: 0 } } })
    const inserts = callsMatching('INSERT INTO partners')
    expect(inserts).toHaveLength(2)
    expect(inserts[0][0]).toContain('ON CONFLICT (import_key) WHERE import_key IS NOT NULL DO NOTHING')
    expect(inserts.map(([, params]: [string, unknown[]]) => [params[0], params[17], params[18]])).toEqual([
      ['Club Cible', 'club cible|75002', 'to_contact'],
      ['Club Annexe', 'club annexe|75009', 'to_qualify']
    ])
    expect(sendMailMock).not.toHaveBeenCalled()
    expect(callsMatching('partner_email_log')).toEqual([])
    expect(callsMatching('partner_interactions')).toEqual([])
  })

  it('updates only mesh columns of a followed record, never its prospecting fields', async () => {
    mockDatabase([followed()])
    await applyPartnerImport(csv)
    const [text, params] = callsMatching('UPDATE partners')[0]
    const setClause = String(text).split(/\bSET\b/)[1].split(/\bWHERE\b/)[0]
    const columns = Array.from(setClause.matchAll(/(\w+) = \$\d+/g)).map(m => m[1])
    expect(columns).toEqual(['phone', 'source_note'])
    expect(params).toEqual([PARTNER, '+33 1 22 22 22 22', 'Nouvelle note du fichier'])
    for (const column of columns) expect(PARTNER_IMPORT_UPDATABLE_COLUMNS).toContain(column)
    for (const forbidden of ['status', 'owner', 'notes', 'next_action', 'next_follow_up_on', 'meeting_on', 'meeting_report', 'loss_reason', 'contact_opposed', 'agreement_on', 'agreement_formula', 'partner_referent', 'review_on', 'last_contacted_at', 'last_contact_channel', 'possible_offers', 'priority']) {
      expect(PARTNER_IMPORT_UPDATABLE_COLUMNS).not.toContain(forbidden)
      expect(text).not.toMatch(new RegExp(`\\b${forbidden} =`))
    }
  })

  it('changes nothing when replayed on what it already wrote', async () => {
    mockDatabase([
      importedRow(csv, 2, { id: '33333333-3333-4333-8333-333333333333', status: 'to_contact' }),
      importedRow(csv, 3, { id: '44444444-4444-4444-8444-444444444444', status: 'to_qualify' }),
      importedRow(csv, 4, { id: PARTNER, status: 'meeting_planned', owner: 'Claire' })
    ])
    const result = await applyPartnerImport(csv)
    expect(result).toMatchObject({ ok: true, value: { totals: { new: 0, update: 0, unchanged: 3 } } })
    expect(callsMatching('INSERT INTO partners')).toEqual([])
    expect(callsMatching('UPDATE partners')).toEqual([])
  })

  it('reports a line whose e-mail collides at write time instead of failing the whole import', async () => {
    query.mockImplementation(async (text: string) => {
      if (/FROM partners p\s*$/.test(text.trim())) return []
      if (text.includes('INSERT INTO partners')) throw Object.assign(new Error('duplicate'), { code: '23505' })
      return []
    })
    const result = await applyPartnerImport(csvOf({ name: 'Club Course', email: 'course@club.test' }))
    expect(result).toMatchObject({ ok: true, value: { totals: { new: 0, error: 1 } } })
  })
})

describe('prospecting', () => {
  it('lists the eleven statuses with the mandate labels, keeping the former ids', () => {
    expect(PARTNER_STATUSES).toEqual(['to_qualify', 'to_contact', 'contacted', 'interested', 'meeting_planned', 'meeting_done', 'in_discussion', 'partner', 'to_follow_up', 'declined', 'no_follow_up'])
    expect(PARTNER_STATUS_LABELS.in_discussion).toBe('Proposition envoyée / en discussion')
    expect(PARTNER_STATUS_LABELS.partner).toBe('Partenariat conclu')
    expect(PARTNER_STATUS_LABELS.to_follow_up).toBe('À relancer')
    expect(PARTNER_STATUS_LABELS.declined).toBe('Non intéressé')
    expect(PARTNER_STATUS_LABELS.no_follow_up).toBe('Sans suite')
  })

  it('asks for the agreement on « Partenariat conclu » and for a reason on a refusal', () => {
    expect(validatePartnerInput({ venueName: 'A', status: 'partner' }).ok).toBe(false)
    expect(validatePartnerInput({ venueName: 'A', status: 'partner', agreementOn: '2026-12-01', agreementFormula: 'Soirée membres' }))
      .toMatchObject({ ok: true, value: { status: 'partner', agreementOn: '2026-12-01', agreementFormula: 'Soirée membres' } })
    expect(validatePartnerInput({ venueName: 'A', status: 'declined' })).toEqual({ ok: false, error: 'Indiquez le motif de refus ou d’arrêt.' })
    expect(validatePartnerInput({ venueName: 'A', status: 'no_follow_up', lossReason: 'Fermé' }).ok).toBe(true)
  })

  it('validates the mesh and prospecting fields', () => {
    const parsed = validatePartnerInput({ venueName: 'A', postalCode: '75011', scope: 'core', priority: '2', possibleOffers: 'joint_event,ticketing', contactOpposed: 'on', owner: ' Claire ' })
    expect(parsed).toMatchObject({ ok: true, value: { arrondissement: 11, scope: 'core', priority: 2, possibleOffers: ['joint_event', 'ticketing'], contactOpposed: true, owner: 'Claire' } })
    expect(validatePartnerInput({ venueName: 'A', postalCode: '7501' }).ok).toBe(false)
    expect(validatePartnerInput({ venueName: 'A', scope: 'vip' }).ok).toBe(false)
    expect(validatePartnerInput({ venueName: 'A', priority: '9' }).ok).toBe(false)
    expect(validatePartnerInput({ venueName: 'A', possibleOffers: 'cadeau' }).ok).toBe(false)
    expect(validatePartnerInput({ venueName: 'A' })).toMatchObject({ ok: true, value: { contactOpposed: false, possibleOffers: [], status: 'to_contact' } })
  })

  it('refuses to write to a partner marked « opposition au contact »', async () => {
    const templates = DEFAULT_PARTNER_TEMPLATES.map(t => ({ ...t, updated_at: null }))
    query.mockImplementation(async (text: string) => {
      if (text.includes('FROM partner_email_templates')) return templates
      if (text.includes('COUNT(*)::int AS count')) return [{ count: 0 }]
      if (text.includes('FROM partners p WHERE p.id = ANY')) return [dbRow({ email: 'oppose@club.test', contact_opposed: true })]
      return []
    })
    const result = await sendPartnerEmailToSelection([PARTNER], 'approche_1')
    expect(result).toMatchObject({ ok: true, value: { sent: 0, skipped: 1, details: [{ status: 'skipped', reason: 'contact_opposed' }] } })
    expect(sendMailMock).not.toHaveBeenCalled()
    expect(callsMatching('UPDATE partners')).toEqual([])
  })

  it('records the opposition from the file and from the public opt-out page', async () => {
    query.mockResolvedValue([{ id: PARTNER }])
    expect(await setPartnerContactOpposed(PARTNER, true)).toEqual({ ok: true, value: undefined })
    expect(query.mock.calls[0][1]).toEqual([PARTNER, true])
    const page = readFileSync('app/partenaires/ne-plus-contacter/page.tsx', 'utf8')
    expect(page).toMatch(/UPDATE partners SET contact_opposed = TRUE[\s\S]*WHERE lower\(email\) = \$1/)
  })

  it('logs an interaction and moves the last contact forward', async () => {
    query.mockImplementation(async (text: string) => text.includes('INSERT INTO partner_interactions')
      ? [{ id: PARTNER_2, partner_id: PARTNER, occurred_at: '2026-11-28T14:30:00.000Z', channel: 'phone', summary: 'Appel', created_at: '2026-11-28T14:31:00Z' }]
      : [])
    const result = await addPartnerInteraction(PARTNER, { occurredAt: '2026-11-28T15:30', channel: 'phone', summary: ' Appel ' })
    expect(result).toMatchObject({ ok: true, value: { channel: 'phone', summary: 'Appel' } })
    const [insertText, insertParams] = callsMatching('INSERT INTO partner_interactions')[0]
    expect(insertText).toContain("AT TIME ZONE 'Europe/Paris'")
    expect(insertParams).toEqual([PARTNER, '2026-11-28T15:30', 'phone', 'Appel', ADMIN])
    const [updateText, updateParams] = callsMatching('UPDATE partners')[0]
    expect(updateText).toContain('last_contacted_at = $2::timestamptz, last_contact_channel = $3')
    expect(updateText).toContain('last_contacted_at <= $2::timestamptz')
    expect(updateText).not.toMatch(/status =/)
    expect(updateParams).toEqual([PARTNER, '2026-11-28T14:30:00.000Z', 'phone'])
  })

  it('validates an interaction before writing', async () => {
    expect(validateInteractionInput({ channel: 'pigeon', summary: 'x' }).ok).toBe(false)
    expect(validateInteractionInput({ channel: 'email', summary: '' }).ok).toBe(false)
    expect(validateInteractionInput({ channel: 'email', summary: 'x', occurredAt: '2026-02-31T10:00' }).ok).toBe(false)
    expect(validateInteractionInput({ channel: 'visit', summary: 'x', occurredAt: '' })).toEqual({ ok: true, value: { channel: 'visit', summary: 'x', occurredAt: null } })
    expect(await addPartnerInteraction(PARTNER, { channel: 'email', summary: '' })).toMatchObject({ ok: false })
    expect(query).not.toHaveBeenCalled()
  })

  it('filters by category, arrondissement, owner and due follow-ups, and counts per status', async () => {
    await listPartners({ category: 'Club libertin', arrondissement: '4', owner: 'Claire', due: true })
    const [text, params] = query.mock.calls[0]
    expect(params).toEqual([null, null, null, 'Club libertin', 4, 'Claire', true])
    expect(text).toContain("p.next_follow_up_on <= (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Paris')::date")
    await listPartners({ arrondissement: '21' })
    expect(query.mock.calls[1][1][4]).toBeNull()

    query.mockReset()
    query.mockImplementation(async (text: string) => {
      if (text.includes('GROUP BY status')) return [{ status: 'to_contact', count: 16 }, { status: 'to_qualify', count: 19 }]
      if (text.includes('next_follow_up_on <=')) return [{ count: 2 }]
      if (text.includes('DISTINCT owner')) return [{ owner: 'Claire' }]
      if (text.includes('DISTINCT category')) return [{ category: 'Club libertin' }]
      if (text.includes('DISTINCT arrondissement')) return [{ arrondissement: 4 }]
      return []
    })
    const overview = await getPartnerOverview()
    expect(overview).toMatchObject({ total: 35, due: 2, owners: ['Claire'], categories: ['Club libertin'], arrondissements: [4] })
    expect(overview.counts).toMatchObject({ to_contact: 16, to_qualify: 19, partner: 0 })
  })

  it('still moves only « À contacter » to « Contacté » after a sent e-mail', () => {
    const source = readFileSync('actions/partner-actions.ts', 'utf8')
    expect(source).toContain("status = CASE WHEN status = 'to_contact' THEN 'contacted' ELSE status END")
  })
})

describe('prospecting migration', () => {
  const migration = readFileSync('migrations/20261130_partner_prospecting.sql', 'utf8')

  it('adds every column in the forms the release gate reads', () => {
    const declared = (declaredSchema() as Array<{ file: string; table: string; column: string | null }>).filter(d => d.file === '20261130_partner_prospecting.sql')
    const columns = declared.filter(d => d.table === 'partners').map(d => d.column)
    expect(columns).toEqual(expect.arrayContaining([
      'category', 'subcategory', 'brand_group', 'site_label', 'address', 'postal_code', 'arrondissement', 'district',
      'contact_form_url', 'contact_role', 'source_url', 'source_level', 'verified_on', 'scope', 'priority', 'possible_offers',
      'owner', 'last_contact_channel', 'next_action', 'meeting_on', 'meeting_report', 'loss_reason', 'contact_opposed',
      'agreement_on', 'agreement_formula', 'partner_referent', 'review_on', 'import_key', 'source_note'
    ]))
    expect(declared).toContainEqual(expect.objectContaining({ table: 'partner_interactions', column: null }))
  })

  it('is additive and idempotent', () => {
    expect(migration).not.toMatch(/DROP (TABLE|COLUMN)/i)
    expect(migration).not.toMatch(/CREATE (UNIQUE )?INDEX (?!IF NOT EXISTS)/)
    for (const constraint of ['partners_status_check', 'partners_venue_type_check']) {
      expect(migration).toContain(`DROP CONSTRAINT IF EXISTS ${constraint};`)
      expect(migration).toContain(`ADD CONSTRAINT ${constraint} CHECK`)
    }
    for (const status of PARTNER_STATUSES) expect(migration).toContain(`'${status}'`)
    for (const type of ['hotel', 'theatre', 'sauna']) expect(migration).toContain(`'${type}'`)
    expect(migration).toContain('ON partners (import_key) WHERE import_key IS NOT NULL')
    expect(migration).toContain('partner_id UUID NOT NULL REFERENCES partners(id) ON DELETE CASCADE')
    expect(migration).toContain('created_by UUID REFERENCES users(id) ON DELETE SET NULL')
  })
})

describe('admin view', () => {
  it('keeps the admin shell and offers filters, counts and the import preview', () => {
    const page = readFileSync('app/admin/partenaires/page.tsx', 'utf8')
    for (const part of ['<MainLayout>', '<AdminHeader', '<AdminTabs />']) expect(page).toContain(part)
    const manager = readFileSync('components/admin-partners/partners-manager.tsx', 'utf8')
    for (const label of ['Catégorie', 'Arrondissement', 'Responsable', 'Relances dues', 'Fiches par statut']) expect(manager).toContain(label)
    const importer = readFileSync('components/admin-partners/partner-import.tsx', 'utf8')
    expect(importer).toContain('previewPartnerImport')
    expect(importer).toContain('Confirmer l’import')
    expect(importer).toContain("role='status'")
    const panel = readFileSync('components/admin-partners/partner-panel.tsx', 'utf8')
    for (const label of ['Opposition au contact', 'Historique des échanges', 'Date d’accord', 'Formule retenue', 'Référent du partenaire', 'Date de revue', 'Motif de refus ou de perte']) expect(panel).toContain(label)
  })
})
