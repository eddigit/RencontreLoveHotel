import { beforeEach, describe, expect, it, vi } from 'vitest'

const requireAdminMock = vi.hoisted(() => vi.fn())
const sendMailMock = vi.hoisted(() => vi.fn())
const createTransportMock = vi.hoisted(() => vi.fn(() => ({ sendMail: sendMailMock })))
const sendAllMock = vi.hoisted(() => vi.fn())
const sendMembersMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/db', () => ({ sql: { query: vi.fn() } }))
vi.mock('@/lib/server-auth', () => ({
  requireAdmin: requireAdminMock,
  requireCurrentUser: vi.fn(),
  requireSameUserOrAdmin: vi.fn()
}))
vi.mock('nodemailer', () => ({ default: { createTransport: createTransportMock } }))
vi.mock('@/actions/notification-actions', () => ({
  sendInternalMessageToAllUsers: sendAllMock,
  sendInternalMessageToMembers: sendMembersMock
}))

import { listAnimationHistory, previewAnimationAudience, sendAnimationMessage } from '@/actions/animation-actions'
import { ANIMATION_TEMPLATES } from '@/lib/animation-templates'
import { sql } from '@/lib/db'

const query = sql.query as any
const ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

const counts = (overrides: Record<string, number> = {}) => ({
  internal_count: 10,
  suppressed: 1,
  email_unverified: 2,
  opted_out: 1,
  missing_campaign_opt_in: 3,
  already_sent: 1,
  email_eligible: 2,
  ...overrides
})

const recipient = (index: number, overrides: Record<string, unknown> = {}) => ({
  id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
  email: `membre${index}@example.test`,
  email_verified: true,
  status: 'active',
  is_banned: false,
  campaign_opt_in: true,
  opted_out_at: null,
  suppressed: false,
  ...overrides
})

function routeQueries ({ countRow = counts(), recipients = [recipient(1), recipient(2)], memberIds = [] as string[] } = {}) {
  query.mockImplementation(async (text: string) => {
    const sqlText = text.trim()
    if (sqlText.includes('AS internal_count')) return [countRow]
    if (sqlText.startsWith('SELECT u.id, u.email')) return recipients
    if (/^SELECT u\.id\s+FROM/.test(sqlText)) return memberIds.map(id => ({ id }))
    if (sqlText.startsWith('INSERT INTO email_campaigns')) return [{ id: 'campaign-1' }]
    return []
  })
}

const callsMatching = (pattern: RegExp) => query.mock.calls.filter(([text]: [string]) => pattern.test(text))

const renewal = ANIMATION_TEMPLATES.find(template => template.id === 'renewal')!
const baseSend = { audience: 'all' as const, templateId: 'renewal', title: renewal.title, body: renewal.body }

beforeEach(() => {
  query.mockReset()
  sendMailMock.mockReset()
  sendMailMock.mockResolvedValue({ messageId: 'smtp-id' })
  createTransportMock.mockClear()
  sendAllMock.mockReset()
  sendAllMock.mockResolvedValue({ success: true, sentCount: 9, messageCount: 9, recipientCount: 9, createdConversationCount: 0 })
  sendMembersMock.mockReset()
  sendMembersMock.mockImplementation(async ({ userIds }: { userIds: string[] }) => ({ success: true, sentCount: userIds.length }))
  requireAdminMock.mockReset()
  requireAdminMock.mockResolvedValue({ id: ADMIN, role: 'admin' })
  process.env.SMTP_HOST = 'smtp.example.test'
  process.env.SMTP_PORT = '587'
  process.env.SMTP_USER = 'user'
  process.env.SMTP_PASS = 'pass'
  process.env.NEXT_PUBLIC_BASE_URL = 'https://joug.example.test'
})

describe('admin access', () => {
  it('is required before any query, for every action', async () => {
    requireAdminMock.mockRejectedValue(new Error('Accès administrateur requis'))
    await expect(previewAnimationAudience({ audience: 'all', templateId: 'renewal' })).rejects.toThrow('administrateur')
    await expect(sendAnimationMessage({ ...baseSend, channels: ['internal', 'email'] })).rejects.toThrow('administrateur')
    await expect(listAnimationHistory()).rejects.toThrow('administrateur')
    expect(query).not.toHaveBeenCalled()
    expect(sendAllMock).not.toHaveBeenCalled()
    expect(sendMailMock).not.toHaveBeenCalled()
  })
})

describe('audience preview', () => {
  it('returns counts only, with the reasons members are left out of e-mail', async () => {
    routeQueries()
    const preview = await previewAnimationAudience({ audience: 'women', templateId: 'renewal' })
    expect(preview).toMatchObject({
      internalCount: 10,
      emailAllowedForTemplate: true,
      smtpAvailable: true,
      email: {
        eligible: 2,
        willSend: 2,
        excluded: 8,
        reasons: { missing_campaign_opt_in: 3, opted_out: 1, suppressed: 1, email_unverified: 2, already_sent: 1 }
      }
    })
    const serialized = JSON.stringify(preview)
    expect(serialized).not.toContain('@')
    expect(serialized).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/)
    const [countSql, params] = query.mock.calls[0]
    expect(countSql).toContain('COUNT(*)')
    expect(countSql).not.toMatch(/SELECT\s+u\.email/)
    expect(countSql).toContain("~ '(female|woman|femme)'")
    expect(params).toEqual([ADMIN, 'renewal'])
  })

  it('reports members beyond the 500 cap as excluded', async () => {
    routeQueries({ countRow: counts({ internal_count: 700, email_eligible: 620 }) })
    const preview = await previewAnimationAudience({ audience: 'all', templateId: 'news' })
    expect(preview.email.willSend).toBe(500)
    expect(preview.email.reasons.over_cap).toBe(120)
    expect(preview.email.excluded).toBe(200)
  })

  it('refuses an unknown audience or template', async () => {
    await expect(previewAnimationAudience({ audience: 'everyone' as any, templateId: 'renewal' })).rejects.toThrow('Public')
    await expect(previewAnimationAudience({ audience: 'all', templateId: 'nope' })).rejects.toThrow('Modèle')
    expect(query).not.toHaveBeenCalled()
  })
})

describe('internal channel', () => {
  it('delegates the whole membership to the existing broadcast', async () => {
    routeQueries()
    const result = await sendAnimationMessage({ ...baseSend, channels: ['internal'] })
    expect(sendAllMock).toHaveBeenCalledWith({ title: renewal.title, description: renewal.body, renewalFlyer: true, priority: 'normal' })
    expect(sendMembersMock).not.toHaveBeenCalled()
    expect(createTransportMock).not.toHaveBeenCalled()
    expect(result).toMatchObject({ status: 'done', internal: { requested: true, sent: 9, failed: false }, email: { requested: false, sent: 0 } })
    expect(callsMatching(/INSERT INTO member_broadcasts/)).toHaveLength(1)
  })

  it('delegates a group to the existing selected-members delivery, in batches of 500', async () => {
    const ids = Array.from({ length: 501 }, (_, index) => recipient(index).id)
    routeQueries({ memberIds: ids })
    const result = await sendAnimationMessage({ ...baseSend, audience: 'couples', channels: ['internal'] })
    expect(sendAllMock).not.toHaveBeenCalled()
    expect(sendMembersMock).toHaveBeenCalledTimes(2)
    expect(sendMembersMock.mock.calls[0][0].userIds).toHaveLength(500)
    expect(sendMembersMock.mock.calls[1][0].userIds).toEqual([ids[500]])
    expect(result).toMatchObject({ status: 'done', internal: { sent: 501 } })
    const [groupSql] = callsMatching(/^\s*SELECT u\.id\s+FROM/)[0]
    expect(groupSql).toContain("LIKE '%couple%'")
    expect(groupSql).toContain('COALESCE(u.is_banned, false) = false')
  })

  it('does not throw when the delivery fails part way', async () => {
    routeQueries()
    sendAllMock.mockRejectedValue(new Error('db down'))
    const result = await sendAnimationMessage({ ...baseSend, channels: ['internal'] })
    expect(result).toMatchObject({ status: 'done', internal: { failed: true } })
  })
})

describe('e-mail channel', () => {
  it('selects only consenting, verified, unsuppressed, active members', async () => {
    routeQueries()
    await sendAnimationMessage({ ...baseSend, channels: ['email'] })
    const [recipientSql, params] = callsMatching(/^\s*SELECT u\.id, u\.email/)[0]
    expect(recipientSql).toContain('ep.campaign_opt_in IS TRUE')
    expect(recipientSql).toContain('ep.opted_out_at IS NULL')
    expect(recipientSql).toContain('u.email_verified IS TRUE')
    expect(recipientSql).toContain('email_suppression_list')
    expect(recipientSql).toContain('es.hit IS NULL')
    expect(recipientSql).toContain("COALESCE(u.status, 'active') = 'active'")
    expect(recipientSql).toContain('COALESCE(u.is_banned, false) = false')
    expect(recipientSql).toContain('LIMIT 500')
    expect(params).toEqual([ADMIN, 'renewal'])
  })

  it('double-checks every row against the shared e-mail policy', async () => {
    routeQueries({
      recipients: [
        recipient(1),
        recipient(2, { campaign_opt_in: false }),
        recipient(3, { opted_out_at: new Date() }),
        recipient(4, { suppressed: true }),
        recipient(5, { is_banned: true }),
        recipient(6, { email_verified: false })
      ]
    })
    const result = await sendAnimationMessage({ ...baseSend, channels: ['email'] })
    expect(sendMailMock).toHaveBeenCalledTimes(1)
    expect(sendMailMock.mock.calls[0][0].to).toBe('membre1@example.test')
    expect(result).toMatchObject({ status: 'done', email: { sent: 1 } })
  })

  it('logs every attempt, links to the e-mail preferences and reports partial failures', async () => {
    routeQueries()
    sendMailMock.mockResolvedValueOnce({ messageId: 'ok-1' }).mockRejectedValueOnce(new Error('550 mailbox unavailable'))
    const result = await sendAnimationMessage({ ...baseSend, channels: ['email'] })

    expect(result).toMatchObject({ status: 'done', email: { requested: true, sent: 1, failed: 1, skipped: 8, campaignId: 'campaign-1' } })
    const logs = callsMatching(/INSERT INTO email_send_logs/)
    expect(logs).toHaveLength(2)
    const statuses = logs.map(([, params]: [string, unknown[]]) => params[3]).sort()
    expect(statuses).toEqual(['error', 'sent'])
    for (const [, params] of logs) {
      expect(params[0]).toBe('campaign-1')
      expect(JSON.parse(params[6] as string)).toMatchObject({ source: 'animation', templateId: 'renewal' })
    }

    const mail = sendMailMock.mock.calls[0][0]
    expect(mail.html).toContain('joug-retour-au-cercle.jpg')
    // Objet neutre : rien ne révèle la nature du site dans une boîte partagée.
    expect(mail.subject).toBe('Des nouvelles de votre compte')
    expect(mail.subject).not.toMatch(/love|hotel|rencontre/i)
    expect(mail.from).toEqual(expect.objectContaining({ name: 'Joug' }))
    expect(mail.text).toMatch(/https:\/\/joug\.example\.test\/(actualites\/desinscription\?t=|profile\?tab=emails)/)
    expect(mail.headers['List-Unsubscribe']).toMatch(/^<https:\/\/joug\.example\.test\//)
    expect(mail.text).not.toContain('/unsubscribe')

    expect(callsMatching(/INSERT INTO email_campaigns/)).toHaveLength(1)
    const [, updateParams] = callsMatching(/UPDATE email_campaigns/)[0]
    expect(updateParams).toEqual(['campaign-1', 'sent', 1, 1])
  })

  it('never e-mails more than 500 members in one send, three at a time', async () => {
    routeQueries({
      countRow: counts({ internal_count: 650, email_eligible: 600 }),
      recipients: Array.from({ length: 600 }, (_, index) => recipient(index))
    })
    let inFlight = 0
    let peak = 0
    sendMailMock.mockImplementation(async () => {
      inFlight += 1
      peak = Math.max(peak, inFlight)
      await new Promise(resolve => setTimeout(resolve, 0))
      inFlight -= 1
      return { messageId: 'x' }
    })
    const result = await sendAnimationMessage({ ...baseSend, channels: ['email'] })
    expect(sendMailMock).toHaveBeenCalledTimes(500)
    expect(peak).toBeLessThanOrEqual(3)
    expect(peak).toBeGreaterThan(1)
    expect(result).toMatchObject({ status: 'done', email: { sent: 500, failed: 0, skipped: 150 } })
  })

  it('returns smtp_unavailable and sends nothing when SMTP is not configured', async () => {
    delete process.env.SMTP_HOST
    routeQueries()
    const result = await sendAnimationMessage({ ...baseSend, channels: ['internal', 'email'] })
    expect(result).toEqual({ status: 'smtp_unavailable' })
    expect(query).not.toHaveBeenCalled()
    expect(sendAllMock).not.toHaveBeenCalled()
    expect(createTransportMock).not.toHaveBeenCalled()
  })

  it('never e-mails the news consent request', async () => {
    routeQueries()
    const consent = ANIMATION_TEMPLATES.find(template => template.id === 'news_consent')!
    const result = await sendAnimationMessage({ ...baseSend, templateId: consent.id, title: consent.title, body: consent.body, channels: ['email'] })
    expect(result.status).toBe('invalid')
    expect(query).not.toHaveBeenCalled()
    expect(sendMailMock).not.toHaveBeenCalled()
  })

  it('sends nothing at all when preparation fails', async () => {
    query.mockRejectedValue(new Error('db down'))
    const result = await sendAnimationMessage({ ...baseSend, channels: ['internal', 'email'] })
    expect(result.status).toBe('error')
    expect(sendAllMock).not.toHaveBeenCalled()
    expect(sendMailMock).not.toHaveBeenCalled()
  })
})

describe('templates', () => {
  it('are French, without emojis, and include the four required messages', () => {
    expect(ANIMATION_TEMPLATES.map(template => template.label)).toEqual([
      'Renouveau du site', 'Nouveautés', 'Invitation à revenir', 'Demande d’accord pour les actualités',
      'Actualiser son profil', 'Sonder les envies de sorties', 'Inviter à animer le cercle'
    ])
    for (const template of ANIMATION_TEMPLATES) {
      expect(`${template.title}${template.body}`).not.toMatch(/\p{Extended_Pictographic}/u)
      expect(template.body).toMatch(/vous/i)
    }
    expect(renewal.body).toContain('Joug Rencontre')
    expect(renewal.body).toContain('Love Hotel Rencontre')
  })
})

describe('history', () => {
  it('says it is unavailable rather than failing when the table is missing', async () => {
    query.mockRejectedValue(new Error('relation "member_broadcasts" does not exist'))
    await expect(listAnimationHistory()).resolves.toEqual({ available: false, entries: [] })
  })
})
