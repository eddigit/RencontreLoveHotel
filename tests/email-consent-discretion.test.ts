import { readFileSync } from 'fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const queryMock = vi.hoisted(() => vi.fn())
const sendMailMock = vi.hoisted(() => vi.fn())
vi.mock('@/lib/db', () => ({ sql: { query: queryMock } }))
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail: sendMailMock }) } }))

import { applyEmailUnsubscribe, applyRegistrationEmailChoices, normalizeRegistrationEmailChoices } from '@/lib/email-consent'
import { emailUnsubscribeLinks, unsubscribeHeaders, verifyEmailUnsubscribeToken, verifyNewsUnsubscribeToken } from '@/lib/news-unsubscribe'
import { isHardBounceError, memberMailFrom } from '@/lib/email-sender'
import { isPublicPath } from '@/lib/route-access'

const MEMBER = '11111111-1111-4111-8111-111111111111'

beforeEach(() => {
  queryMock.mockReset(); sendMailMock.mockReset()
  vi.stubEnv('NEXTAUTH_SECRET', 'secret-de-test')
  vi.stubEnv('SMTP_FROM', 'noreply@exemple.test')
  vi.stubEnv('SMTP_HOST', 'smtp.test'); vi.stubEnv('SMTP_PORT', '587'); vi.stubEnv('SMTP_USER', 'u'); vi.stubEnv('SMTP_PASS', 'p')
})

describe('désinscription par type', () => {
  it('un lien d’alertes ne vaut pas pour les actualités, et inversement', () => {
    const links = emailUnsubscribeLinks(MEMBER, 'https://x.test/', 'activity')
    const token = new URL(links.page).searchParams.get('t')
    expect(new URL(links.page).searchParams.get('s')).toBe('activity')
    expect(verifyEmailUnsubscribeToken(token, 'activity')).toBe(MEMBER)
    expect(verifyNewsUnsubscribeToken(token)).toBeNull()
  })
  it('en-têtes de désinscription en un clic (RFC 8058)', () => {
    const headers = unsubscribeHeaders(emailUnsubscribeLinks(MEMBER, 'https://x.test', 'news'))
    expect(headers['List-Unsubscribe']).toMatch(/^<https:\/\/x\.test\/api\/email\/unsubscribe\?t=/)
    expect(headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
    expect(isPublicPath('/api/email/unsubscribe')).toBe(true)
  })
  it('la désinscription est appliquée et journalisée avec sa date', async () => {
    queryMock.mockResolvedValue([])
    await applyEmailUnsubscribe(MEMBER, 'activity', 'one_click')
    expect(queryMock.mock.calls[0][1]).toEqual([MEMBER, false, true, 'one_click'])
    expect(queryMock.mock.calls[1][0]).toContain('INSERT INTO email_consent_events')
    expect(queryMock.mock.calls[1][1]).toEqual([MEMBER, 'one_click', 'activity', false])
  })
  it('un clic en POST désinscrit ; un GET ne change rien', async () => {
    queryMock.mockResolvedValue([])
    const links = emailUnsubscribeLinks(MEMBER, 'https://x.test', 'news')
    const { POST, GET } = await import('@/app/api/email/unsubscribe/route')
    const { NextRequest } = await import('next/server')
    expect((await GET(new NextRequest(links.oneClick!))).status).toBe(303)
    expect(queryMock).not.toHaveBeenCalled()
    expect((await POST(new NextRequest(links.oneClick!, { method: 'POST', body: 'List-Unsubscribe=One-Click' }))).status).toBe(200)
    expect(queryMock).toHaveBeenCalled()
    expect((await POST(new NextRequest(links.oneClick!.replace(/t=[^&]+/, 't=faux'), { method: 'POST' }))).status).toBe(400)
  })
})

describe('inscription : cases facultatives', () => {
  it('non cochées par défaut, et oui comme non enregistrés', async () => {
    const page = readFileSync('app/register/page.tsx', 'utf8')
    expect(page).toContain('newsOptIn: false')
    expect(page).toContain('activityOptIn: false')
    expect(page).toContain('Recevoir les actualités et les prochains rendez-vous du cercle par e-mail')
    queryMock.mockResolvedValueOnce([{ user_id: MEMBER }]).mockResolvedValueOnce([])
    await applyRegistrationEmailChoices(MEMBER, normalizeRegistrationEmailChoices({ news: false, activity: true }), 'registration')
    expect(queryMock.mock.calls[0][1]).toEqual([MEMBER, false, true, 'registration'])
    expect(queryMock.mock.calls[1][1]).toEqual([MEMBER, 'registration', 'news', false, 'activity', true])
  })
  it('aucune trace inventée quand les cases n’ont pas été montrées', async () => {
    await applyRegistrationEmailChoices(MEMBER, normalizeRegistrationEmailChoices(undefined), 'registration')
    expect(queryMock).not.toHaveBeenCalled()
  })
})

describe('discrétion', () => {
  it('expéditeur au nom neutre', () => {
    expect(memberMailFrom()).toEqual({ name: 'Joug', address: 'noreply@exemple.test' })
  })
  it('alerte : objet neutre, lien et en-têtes de désinscription', async () => {
    queryMock
      .mockResolvedValueOnce([{ email: 'a@exemple.test', email_verified: true, status: 'active', is_banned: false, activity_email_consent: true, message_email_enabled: true }])
      .mockResolvedValueOnce([{ id: 'claim' }])
      .mockResolvedValue([])
    sendMailMock.mockResolvedValue({})
    const { sendMemberActivityEmail } = await import('@/lib/member-activity-email')
    const result = await sendMemberActivityEmail({ recipientId: MEMBER, purpose: 'message_alert', notificationKey: 'k', subject: 'Nouvelle notification sur votre compte', text: 'Vous avez reçu un nouveau message.', path: '/messages' })
    expect(result).toEqual({ sent: true })
    const mail = sendMailMock.mock.calls[0][0]
    expect(mail.from).toEqual({ name: 'Joug', address: 'noreply@exemple.test' })
    expect(mail.text).toContain('/actualites/desinscription?t=')
    expect(mail.text).toContain('s=activity')
    expect(mail.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
  })
  it('les objets des alertes ne révèlent rien', () => {
    for (const file of ['actions/conversation-actions.ts', 'actions/user-actions.ts', 'actions/event-actions.ts']) {
      const subjects = [...readFileSync(file, 'utf8').matchAll(/subject: '([^']+)'/g)].map(m => m[1])
      for (const subject of subjects) expect(subject).not.toMatch(/match|rencontre|love|hotel/i)
    }
  })
})

describe('rebonds et plaintes', () => {
  it('reconnaît un rejet définitif', () => {
    expect(isHardBounceError({ responseCode: 550, response: '550 5.1.1 user unknown' })).toBe(true)
    expect(isHardBounceError({ responseCode: 451 })).toBe(false)
  })
  it('webhook : inactif sans jeton, refuse un mauvais jeton, bloque un rebond et désinscrit une plainte', async () => {
    const { POST } = await import('@/app/api/email/provider-events/route')
    const { NextRequest } = await import('next/server')
    const call = (token: string | null, body: unknown) => POST(new NextRequest('https://x.test/api/email/provider-events', {
      method: 'POST', body: JSON.stringify(body), headers: token ? { authorization: `Bearer ${token}` } : {}
    }))
    vi.stubEnv('BREVO_WEBHOOK_TOKEN', '')
    expect((await call('x', {})).status).toBe(503)
    vi.stubEnv('BREVO_WEBHOOK_TOKEN', 'jeton-webhook')
    expect((await call('mauvais', {})).status).toBe(401)
    queryMock.mockResolvedValueOnce([{ id: 's1' }])
    let res = await call('jeton-webhook', { event: 'hard_bounce', email: 'A@Exemple.test' })
    expect(await res.json()).toEqual({ ok: true, handled: 1 })
    expect(queryMock.mock.calls[0][1]).toEqual(['a@exemple.test', 'hard_bounce', 'provider:hard_bounce'])
    queryMock.mockReset()
    queryMock.mockResolvedValueOnce([{ id: 's2' }]).mockResolvedValueOnce([{ id: MEMBER }]).mockResolvedValue([])
    res = await call('jeton-webhook', [{ event: 'spam', email: 'b@exemple.test' }])
    expect(await res.json()).toEqual({ ok: true, handled: 1 })
    expect(queryMock.mock.calls[0][1]).toEqual(['b@exemple.test', 'complaint', 'provider:spam'])
    expect(queryMock.mock.calls[2][1]).toEqual([MEMBER, true, true, 'provider:spam'])
  })
})
