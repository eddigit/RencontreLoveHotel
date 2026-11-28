import { readFileSync } from 'fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const requireCurrentUserMock = vi.hoisted(() => vi.fn())
const sendNotificationMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/db', () => ({ sql: { query: vi.fn() } }))
vi.mock('@/lib/server-auth', () => ({ requireCurrentUser: requireCurrentUserMock }))
vi.mock('web-push', () => ({ default: { setVapidDetails: vi.fn(), sendNotification: sendNotificationMock } }))

import { deletePushSubscription, savePushSubscription, sendTestPush } from '@/actions/push-subscription-actions'
import { DISCREET_PUSH_TEXT, discreetPayload, sendDiscreetPush } from '@/lib/push-notifications'
import { sql } from '@/lib/db'

const query = sql.query as any
const MEMBER = '11111111-1111-4111-8111-111111111111'
const device = { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' } }

beforeEach(() => {
  query.mockReset(); query.mockResolvedValue([])
  sendNotificationMock.mockReset()
  requireCurrentUserMock.mockReset(); requireCurrentUserMock.mockResolvedValue({ id: MEMBER, role: 'user' })
  process.env.VAPID_PUBLIC_KEY = 'public'; process.env.VAPID_PRIVATE_KEY = 'private'
})

describe('discreet lock-screen text', () => {
  it('never names anyone nor quotes a message', () => {
    for (const text of Object.values(DISCREET_PUSH_TEXT)) expect(text).not.toMatch(/\{|\$|de [A-Z]/)
    const payload = discreetPayload('new_message', '/messages/abc')!
    expect(payload).toMatchObject({ web_push: 8030, notification: { title: 'Joug', body: 'Vous avez un nouveau message.' } })
    expect(payload.notification.navigate).toMatch(/\/messages\/abc$/)
  })

  it('sends nothing for types without a discreet text', async () => {
    expect(discreetPayload('password')).toBeNull()
    expect(await sendDiscreetPush(MEMBER, 'password')).toEqual({ sent: 0 })
    expect(sendNotificationMock).not.toHaveBeenCalled()
  })

  it('sends nothing while the server key is not configured', async () => {
    delete process.env.VAPID_PRIVATE_KEY
    expect(await sendDiscreetPush(MEMBER, 'new_message')).toEqual({ sent: 0 })
    expect(query).not.toHaveBeenCalled()
  })

  it('removes a device the push service says is gone, and never throws', async () => {
    query.mockImplementation(async (text: string) => text.startsWith('SELECT endpoint') ? [{ endpoint: device.endpoint, p256dh: 'a', auth: 'b' }] : [])
    sendNotificationMock.mockRejectedValue(Object.assign(new Error('gone'), { statusCode: 410 }))
    await expect(sendDiscreetPush(MEMBER, 'new_message', '/messages/x')).resolves.toEqual({ sent: 0 })
    expect(query.mock.calls.some(([text, params]: [string, unknown[]]) => text.startsWith('DELETE FROM push_subscriptions') && params[0] === device.endpoint)).toBe(true)
  })
})

describe('device subscriptions', () => {
  it('requires a signed-in member', async () => {
    requireCurrentUserMock.mockRejectedValue(new Error('Authentification requise'))
    await expect(savePushSubscription(device)).rejects.toThrow('Authentification')
    expect(query).not.toHaveBeenCalled()
  })

  it('refuses malformed or non-https subscriptions', async () => {
    await expect(savePushSubscription({ ...device, endpoint: 'http://evil.test/x' })).rejects.toThrow('invalide')
    await expect(savePushSubscription({ ...device, keys: { p256dh: "x'; DROP", auth: 'y' } })).rejects.toThrow('invalide')
  })

  it('stores the device for the signed-in member and deletes only their own', async () => {
    await savePushSubscription(device)
    const insert = query.mock.calls.find(([text]: [string]) => text.includes('INSERT INTO push_subscriptions'))
    expect(insert[1]).toEqual([device.endpoint, MEMBER, device.keys.p256dh, device.keys.auth])
    await deletePushSubscription(device.endpoint)
    const remove = query.mock.calls.find(([text]: [string]) => text.startsWith('DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2'))
    expect(remove[1]).toEqual([device.endpoint, MEMBER])
  })
})

describe('wiring', () => {
  it('pushes from every in-app notification, shows it in the service worker and offers a switch', () => {
    expect(readFileSync('lib/notification-service.ts', 'utf8')).toContain('await sendDiscreetPush(input.userId, input.type, input.link)')
    const sw = readFileSync('app/sw.js/route.ts', 'utf8')
    expect(sw).toContain("addEventListener('push'")
    expect(sw).toContain('showNotification')
    expect(sw).toContain("addEventListener('notificationclick'")
    expect(readFileSync('app/profile/page.tsx', 'utf8')).toContain('<PushNotificationsCard />')
    expect(readFileSync('app/layout.tsx', 'utf8')).toContain('<PushInviteBanner />')
    expect(readFileSync('app/privacy/page.tsx', 'utf8')).toContain('Notifications sur téléphone')
  })
})

describe('test notification', () => {
  it('goes only to the signed-in member, with the neutral test text', async () => {
    query.mockImplementation(async (text: string) => text.startsWith('SELECT endpoint') ? [{ endpoint: device.endpoint, p256dh: 'a', auth: 'b' }] : [])
    sendNotificationMock.mockResolvedValue({})
    expect(await sendTestPush()).toEqual({ sent: 1 })
    const select = query.mock.calls.find(([text]: [string]) => text.startsWith('SELECT endpoint'))
    expect(select[1]).toEqual([MEMBER])
    expect(JSON.parse(sendNotificationMock.mock.calls[0][1]).notification.body).toContain('notification de test')
  })
})
