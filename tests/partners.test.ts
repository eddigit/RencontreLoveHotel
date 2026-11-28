import { readFileSync } from 'fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const requireAdminMock = vi.hoisted(() => vi.fn())
const sendMailMock = vi.hoisted(() => vi.fn())
const createTransportMock = vi.hoisted(() => vi.fn(() => ({ sendMail: sendMailMock })))

vi.mock('@/lib/db', () => ({ sql: { query: vi.fn() } }))
vi.mock('@/lib/server-auth', () => ({ requireAdmin: requireAdminMock }))
vi.mock('nodemailer', () => ({ default: { createTransport: createTransportMock } }))

import * as actions from '@/actions/partner-actions'
import {
  createPartner,
  importPartners,
  listPartners,
  sendPartnerEmail,
  sendPartnerEmailToSelection,
  updatePartner
} from '@/actions/partner-actions'
import { createOptOutToken, optOutUrl, sendPartnerMail, verifyOptOutToken } from '@/lib/partner-mailer'
import {
  DEFAULT_PARTNER_TEMPLATES,
  PARTNER_EMAIL_SIGNATURE,
  parsePartnerImport,
  renderPartnerTemplate,
  validateOfferInput,
  validatePartnerInput,
  validateVenueInput
} from '@/lib/partners'
import { isPublicPath } from '@/lib/route-access'
import { sql } from '@/lib/db'

const query = sql.query as any
const ADMIN = '99999999-9999-4999-8999-999999999999'
const PARTNER = '11111111-1111-4111-8111-111111111111'
const PARTNER_2 = '22222222-2222-4222-8222-222222222222'

const partnerRow = (overrides: Record<string, unknown> = {}) => ({
  id: PARTNER, venue_name: 'Le Bar Doré', venue_type: 'bar', contact_name: 'Claire', email: 'contact@bardore.fr',
  phone: null, city: 'Paris', website: null, notes: null, status: 'to_contact', last_contacted_at: null,
  next_follow_up_on: null, created_at: '2026-11-20T10:00:00Z', updated_at: '2026-11-20T10:00:00Z', opted_out: false,
  ...overrides
})
const templateRows = DEFAULT_PARTNER_TEMPLATES.map(t => ({ ...t, updated_at: '2026-11-20T10:00:00Z' }))

/** Answers the send flow's queries: templates, today's count, partners. */
function mockSendQueries ({ sentToday = 0, partners = [partnerRow()] }: { sentToday?: number; partners?: any[] } = {}) {
  query.mockImplementation(async (text: string) => {
    if (text.includes('FROM partner_email_templates')) return templateRows
    if (text.includes('COUNT(*)::int AS count')) return [{ count: sentToday }]
    if (text.includes('FROM partners p WHERE p.id = ANY')) return partners
    return []
  })
}
const callsMatching = (fragment: string) => query.mock.calls.filter(([text]: [string]) => text.includes(fragment))

beforeEach(() => {
  query.mockReset(); query.mockResolvedValue([])
  sendMailMock.mockReset(); sendMailMock.mockResolvedValue({ messageId: 'x' })
  createTransportMock.mockClear()
  requireAdminMock.mockReset(); requireAdminMock.mockResolvedValue({ id: ADMIN, role: 'admin' })
  process.env.PARTNER_SMTP_USER = 'jougworld@gmail.com'
  process.env.PARTNER_SMTP_PASS = 'app-password'
  process.env.NEXTAUTH_SECRET = 'test-secret'
  process.env.NEXTAUTH_URL = 'https://joug.test/'
})

describe('partner actions access', () => {
  it('requires an admin before any query, for every exported action', async () => {
    requireAdminMock.mockRejectedValue(new Error('Accès administrateur requis'))
    const exported = Object.entries(actions).filter(([, value]) => typeof value === 'function') as Array<[string, (...args: any[]) => Promise<unknown>]>
    expect(exported.length).toBeGreaterThanOrEqual(14)
    for (const [name, fn] of exported) {
      await expect(fn(PARTNER, { venueName: 'x' }), name).rejects.toThrow('administrateur')
    }
    expect(query).not.toHaveBeenCalled()
    expect(sendMailMock).not.toHaveBeenCalled()
  })

  it('starts every exported action with requireAdmin in the source', () => {
    const source = readFileSync('actions/partner-actions.ts', 'utf8')
    const bodies = source.split(/\nexport async function /).slice(1)
    expect(bodies.length).toBeGreaterThanOrEqual(14)
    for (const body of bodies) expect(body.split('\n').slice(0, 2).join('\n')).toMatch(/await requireAdmin\(\)/)
  })
})

describe('validation', () => {
  it('requires a venue name and normalises the fields', () => {
    expect(validatePartnerInput({ venueName: '  ' })).toEqual({ ok: false, error: 'Le nom du lieu est obligatoire.' })
    const parsed = validatePartnerInput({ venueName: ' Le  Bar ', email: ' Contact@Bar.FR ', website: 'bar.fr', nextFollowUpOn: '2026-12-01' })
    expect(parsed).toMatchObject({ ok: true, value: { venueName: 'Le Bar', email: 'contact@bar.fr', website: 'https://bar.fr/', venueType: 'other', status: 'to_contact', nextFollowUpOn: '2026-12-01' } })
  })

  it('rejects bad emails, types, statuses, dates and links', () => {
    expect(validatePartnerInput({ venueName: 'A', email: 'pas-un-email' }).ok).toBe(false)
    expect(validatePartnerInput({ venueName: 'A', venueType: 'casino' }).ok).toBe(false)
    expect(validatePartnerInput({ venueName: 'A', status: 'vip' }).ok).toBe(false)
    expect(validatePartnerInput({ venueName: 'A', nextFollowUpOn: '2026-02-31' }).ok).toBe(false)
    expect(validatePartnerInput({ venueName: 'A', website: 'javascript:alert(1)' }).ok).toBe(false)
    expect(validateVenueInput({ photoUrls: 'http://insecure.test/a.jpg' }).ok).toBe(false)
    expect(validateVenueInput({ status: 'published' })).toEqual({ ok: false, error: 'Ajoutez une description avant de publier le lieu.' })
    expect(validateOfferInput({ title: 'Verre offert', validFrom: '2026-12-10', validUntil: '2026-12-01' }).ok).toBe(false)
    expect(validateOfferInput({ title: 'Verre offert', promoCode: 'joug-25' })).toMatchObject({ ok: true, value: { promoCode: 'JOUG-25', status: 'draft' } })
  })

  it('returns a message instead of writing when the input is invalid', async () => {
    expect(await createPartner({ venueName: '' })).toEqual({ ok: false, error: 'Le nom du lieu est obligatoire.' })
    expect(await updatePartner('not-a-uuid', { venueName: 'A' })).toEqual({ ok: false, error: 'Partenaire introuvable.' })
    expect(query).not.toHaveBeenCalled()
  })

  it('reports a duplicate email clearly', async () => {
    query.mockRejectedValue(Object.assign(new Error('duplicate'), { code: '23505' }))
    expect(await createPartner({ venueName: 'A', email: 'a@b.fr' })).toEqual({ ok: false, error: 'Un partenaire utilise déjà cette adresse email.' })
  })

  it('filters and searches the list with bound parameters', async () => {
    await listPartners({ status: 'contacted', type: 'spa', search: "50%_l'eau" })
    expect(query.mock.calls[0][1]).toEqual(['contacted', 'spa', "%50\\%\\_l'eau%", null, null, null, false])
    await listPartners({ status: 'nope', type: 'nope' })
    expect(query.mock.calls[1][1]).toEqual([null, null, null, null, null, null, false])
  })
})

describe('import', () => {
  it('reads name ; email ; type ; city lines and reports bad ones', () => {
    const { rows, errors } = parsePartnerImport([
      '# lieux à démarcher',
      'Le Bar Doré ; Contact@BarDore.fr ; bar ; Paris',
      '',
      'Spa Lumière ; ; Spa ; Paris',
      'Chambre 12 ; c12@love.fr ; Love Room',
      'Sans type',
      ' ; x@y.fr ; bar ; Paris',
      'Double ; contact@bardore.fr ; bar ; Paris',
      'Casino ; casino@x.fr ; casino ; Paris',
      'Mauvais ; pas-un-email ; bar ; Paris',
      'Trop ; a@b.fr ; bar ; Paris ; en trop'
    ].join('\n'))
    expect(rows).toEqual([
      { line: 2, venueName: 'Le Bar Doré', email: 'contact@bardore.fr', venueType: 'bar', city: 'Paris' },
      { line: 4, venueName: 'Spa Lumière', email: null, venueType: 'spa', city: 'Paris' },
      { line: 5, venueName: 'Chambre 12', email: 'c12@love.fr', venueType: 'love_room', city: null },
      { line: 6, venueName: 'Sans type', email: null, venueType: 'other', city: null }
    ])
    expect(errors.map(e => e.line)).toEqual([7, 8, 9, 10, 11])
  })

  it('inserts the valid rows in one query and counts known emails as duplicates', async () => {
    query.mockResolvedValueOnce([{ id: PARTNER }])
    const result = await importPartners('A ; a@a.fr ; bar ; Paris\nB ; b@b.fr ; club ; Paris\nC ; nope ; bar')
    expect(result).toEqual({ ok: true, value: { created: 1, duplicates: 1, errors: [{ line: 3, message: 'Adresse email invalide : nope' }] } })
    const [text, params] = query.mock.calls[0]
    expect(text).toContain('ON CONFLICT ((lower(email))) WHERE email IS NOT NULL DO NOTHING')
    expect(params).toEqual([['A', 'B'], ['a@a.fr', 'b@b.fr'], ['bar', 'club'], ['Paris', 'Paris'], ADMIN])
  })
})

describe('templates', () => {
  it('fills placeholders and leaves unknown or empty ones blank', () => {
    const values = { venue_name: 'Le Bar Doré', contact_name: 'Claire', unsubscribe_url: 'https://x.test/u' }
    expect(renderPartnerTemplate('Bonjour {{contact_name}}, {{ venue_name }} {{inconnu}}!', values)).toBe('Bonjour Claire, Le Bar Doré !')
    expect(renderPartnerTemplate('Bonjour {{contact_name}},', { contact_name: '' })).toBe('Bonjour,')
    expect(renderPartnerTemplate('Lien : {{unsubscribe_url}}', values)).toBe('Lien : https://x.test/u')
  })

  it('ships the four default templates, in French, signed, without emojis', () => {
    expect(DEFAULT_PARTNER_TEMPLATES.map(t => t.key)).toEqual(['approche_1', 'relance', 'bienvenue_partenaire', 'proposition_offre'])
    for (const template of DEFAULT_PARTNER_TEMPLATES) {
      expect(template.body).toContain(PARTNER_EMAIL_SIGNATURE)
      expect(template.body).toContain('{{venue_name}}')
      expect(template.body + template.subject).not.toMatch(/\p{Extended_Pictographic}/u)
      expect(template.body).not.toMatch(/\btu\b|\bton\b|\bta\b/)
    }
    expect(PARTNER_EMAIL_SIGNATURE).toBe("L'équipe Joug Rencontre — jougworld@gmail.com")
    expect(DEFAULT_PARTNER_TEMPLATES[0].body).toMatch(/cercle privé.*adultes à Paris/)
  })
})

describe('opt-out token', () => {
  it('round-trips the lowercased email', () => {
    const token = createOptOutToken('Contact@BarDore.FR')
    expect(verifyOptOutToken(token)).toBe('contact@bardore.fr')
    expect(optOutUrl('contact@bardore.fr')).toBe(`https://joug.test/partenaires/ne-plus-contacter?t=${encodeURIComponent(token)}`)
  })

  it('rejects altered, truncated or foreign tokens', () => {
    const token = createOptOutToken('contact@bardore.fr')
    const [encoded, mac] = token.split('.')
    const otherEmail = Buffer.from('victime@exemple.fr').toString('base64url')
    expect(verifyOptOutToken(`${otherEmail}.${mac}`)).toBeNull()
    expect(verifyOptOutToken(`${encoded}.${mac.slice(0, -2)}AA`)).toBeNull()
    expect(verifyOptOutToken(encoded)).toBeNull()
    expect(verifyOptOutToken('')).toBeNull()
    expect(verifyOptOutToken(undefined)).toBeNull()
    process.env.NEXTAUTH_SECRET = 'another-secret'
    expect(verifyOptOutToken(token)).toBeNull()
  })

  it('is a public page that records the opt-out', () => {
    expect(isPublicPath('/partenaires/ne-plus-contacter')).toBe(true)
    expect(isPublicPath('/partenaires')).toBe(false)
    const page = readFileSync('app/partenaires/ne-plus-contacter/page.tsx', 'utf8')
    expect(page).toContain('verifyOptOutToken')
    expect(page).toContain('INSERT INTO partner_email_optouts')
  })
})

describe('sending', () => {
  it('uses Gmail over TLS with credentials from the environment and ends with an opt-out line', async () => {
    expect(await sendPartnerMail({ to: 'contact@bardore.fr', subject: 'Objet', body: 'Bonjour.' })).toEqual({ sent: true })
    expect(createTransportMock).toHaveBeenCalledWith({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: 'jougworld@gmail.com', pass: 'app-password' } })
    const message = sendMailMock.mock.calls[0][0]
    expect(message.text).toMatch(/Pour ne plus être contacté : https:\/\/joug\.test\/partenaires\/ne-plus-contacter\?t=/)
    expect(message.html).toContain('<a href="https://joug.test/partenaires/ne-plus-contacter?t=')
    expect(message.headers['List-Unsubscribe']).toContain('/partenaires/ne-plus-contacter?t=')
    expect(readFileSync('lib/partner-mailer.ts', 'utf8')).not.toMatch(/console\.|log\(/)
  })

  it('refuses without SMTP credentials and the UI explains why', async () => {
    delete process.env.PARTNER_SMTP_PASS
    expect(await sendPartnerMail({ to: 'a@b.fr', subject: 's', body: 'b' })).toEqual({ sent: false, reason: 'smtp_unconfigured' })
    mockSendQueries()
    expect(await sendPartnerEmail(PARTNER, 'approche_1')).toMatchObject({ ok: true, value: { sent: 0, reason: 'smtp_unconfigured' } })
    expect(sendMailMock).not.toHaveBeenCalled()
    expect(callsMatching('INSERT INTO partner_email_log')).toEqual([])
    expect(readFileSync('components/admin-partners/partner-panel.tsx', 'utf8')).toContain('n’est pas configuré')
  })

  it('never writes to an opted-out address or a partner without email, and logs the skip', async () => {
    mockSendQueries({ partners: [partnerRow({ opted_out: true }), partnerRow({ id: PARTNER_2, email: null })] })
    const result = await sendPartnerEmailToSelection([PARTNER, PARTNER_2], 'approche_1')
    expect(result).toMatchObject({ ok: true, value: { sent: 0, skipped: 2 } })
    expect(sendMailMock).not.toHaveBeenCalled()
    const logs = callsMatching('INSERT INTO partner_email_log').map(([, params]: [string, unknown[]]) => [params[0], params[3], params[4]])
    expect(logs).toEqual([[PARTNER, 'skipped', 'opted_out'], [PARTNER_2, 'skipped', 'no_email']])
    expect(callsMatching('UPDATE partners')).toEqual([])
  })

  it('stops at the daily cap of 50, counted since midnight in Paris', async () => {
    mockSendQueries({ sentToday: 50 })
    expect(await sendPartnerEmail(PARTNER, 'approche_1')).toMatchObject({ ok: true, value: { sent: 0, reason: 'daily_cap' } })
    expect(sendMailMock).not.toHaveBeenCalled()
    expect(callsMatching('COUNT(*)::int AS count')[0][0]).toContain("AT TIME ZONE 'Europe/Paris'")

    query.mockReset()
    mockSendQueries({ sentToday: 49, partners: [partnerRow(), partnerRow({ id: PARTNER_2, email: 'deux@spa.fr' })] })
    const result = await sendPartnerEmailToSelection([PARTNER, PARTNER_2], 'relance')
    expect(result).toMatchObject({ ok: true, value: { sent: 1, skipped: 1 } })
    expect(sendMailMock).toHaveBeenCalledTimes(1)
  })

  it('refuses more than 50 recipients per click', async () => {
    const ids = Array.from({ length: 51 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`)
    expect(await sendPartnerEmailToSelection(ids, 'approche_1')).toEqual({ ok: false, error: '50 destinataires au plus par envoi.' })
    expect(query).not.toHaveBeenCalled()
  })

  it('sends, logs and moves a partner from to_contact to contacted', async () => {
    mockSendQueries()
    const result = await sendPartnerEmail(PARTNER, 'approche_1')
    expect(result).toMatchObject({ ok: true, value: { sent: 1, failed: 0, skipped: 0 } })
    const message = sendMailMock.mock.calls[0][0]
    expect(message.to).toBe('contact@bardore.fr')
    expect(message.subject).toBe('Joug Rencontre — proposition de partenariat pour Le Bar Doré')
    expect(message.text).toMatch(/^Bonjour Claire,/)
    expect(message.text).not.toContain('{{')

    const [, logParams] = callsMatching('INSERT INTO partner_email_log')[0]
    expect(logParams).toEqual([PARTNER, 'approche_1', message.subject, 'sent', null, ADMIN])
    const [updateText, updateParams] = callsMatching('UPDATE partners')[0]
    expect(updateText).toContain('last_contacted_at = CURRENT_TIMESTAMP')
    expect(updateText).toContain("CASE WHEN status = 'to_contact' THEN 'contacted' ELSE status END")
    expect(updateParams).toEqual([PARTNER])
  })

  it('logs a failed delivery without changing the partner', async () => {
    mockSendQueries()
    sendMailMock.mockRejectedValue(new Error('Invalid login'))
    expect(await sendPartnerEmail(PARTNER, 'approche_1')).toMatchObject({ ok: true, value: { sent: 0, failed: 1 } })
    const [, logParams] = callsMatching('INSERT INTO partner_email_log')[0]
    expect(logParams[3]).toBe('failed')
    expect(logParams[4]).toBe('Invalid login')
    expect(callsMatching('UPDATE partners')).toEqual([])
  })

  it('seeds the default templates when the table is empty', async () => {
    query.mockImplementation(async (text: string) => {
      if (text.includes('COUNT(*)::int AS count')) return [{ count: 0 }]
      if (text.includes('FROM partners p WHERE p.id = ANY')) return [partnerRow()]
      return []
    })
    await sendPartnerEmail(PARTNER, 'relance')
    const [seedText, seedParams] = callsMatching('INSERT INTO partner_email_templates')[0]
    expect(seedText).toContain('ON CONFLICT (key) DO NOTHING')
    expect(seedParams[0]).toEqual(['approche_1', 'relance', 'bienvenue_partenaire', 'proposition_offre'])
    expect(sendMailMock).toHaveBeenCalledTimes(1)
  })
})

describe('migration', () => {
  it('creates the six partner tables idempotently', () => {
    const migration = readFileSync('migrations/20261129_partners.sql', 'utf8')
    for (const table of ['partners', 'partner_venues', 'partner_offers', 'partner_email_templates', 'partner_email_log', 'partner_email_optouts']) {
      expect(migration).toContain(`CREATE TABLE IF NOT EXISTS ${table} (`)
    }
    expect(migration).toContain('ON partners (lower(email)) WHERE email IS NOT NULL')
    expect(migration).not.toMatch(/CREATE (UNIQUE )?INDEX (?!IF NOT EXISTS)/)
  })
})
