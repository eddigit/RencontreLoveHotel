import { beforeEach, expect, it, vi } from 'vitest'
import { statSync } from 'node:fs'
import { confirmationFor, relaunch } from '@/lib/member-relaunch'
import { previewMemberRelaunch, sendMemberRelaunch } from '@/actions/member-relaunch'
import { sendAnimationMessage } from '@/actions/animation-actions'
import { sendInternalMessageToAllUsers } from '@/actions/notification-actions'

const { query, auth, push } = vi.hoisted(() => ({ push: vi.fn(), query: vi.fn(), auth: vi.fn() }))
vi.mock('@/lib/push-notifications', () => ({ sendDiscreetPush: push }))
vi.mock('@/lib/server-auth', () => ({ requireAdmin: auth }))
vi.mock('@/lib/db', () => ({ withTransaction: (fn: Function) => fn({ query }), sql: { query } }))

let audience: string[]
let sent: boolean
const writes = () => query.mock.calls.filter(([s]) => /INSERT INTO|UPDATE conversations/.test(s))
beforeEach(() => {
  vi.resetAllMocks()
  push.mockResolvedValue({ sent: 1 })
  auth.mockResolvedValue({ id: 'admin' })
  audience = ['a', 'b']
  sent = false
  query.mockImplementation(async (s: string) => {
    if (s.includes('SELECT name')) return { rows: [{ name: 'Gestion' }] }
    if (s.includes('SELECT internal_sent_count')) return { rows: sent ? [{ internal_sent_count: 2 }] : [] }
    if (s.includes('SELECT u.id')) return { rows: audience.map(id => ({ id })) }
    if (s.includes('to_regclass')) return { rows: [{ available: true }] }
    if (s.includes('SELECT DISTINCT user_id FROM push_subscriptions')) return { rows: [{ user_id: 'a' }] }
    if (s.includes('SELECT DISTINCT')) return { rows: [{ user_id: 'a', conversation_id: 'old' }] }
    if (s.includes('INSERT INTO member_broadcasts')) sent = true
    return { rows: [], rowCount: 2 }
  })
})

it('requires admin access for both preview and delivery', async () => {
  auth.mockRejectedValue(new Error('refus'))
  await expect(previewMemberRelaunch()).rejects.toThrow('refus')
  await expect(sendMemberRelaunch({ confirmation: '', review: '' })).rejects.toThrow('refus')
  expect(query).not.toHaveBeenCalled()
})

it('only previews counts and sender, with a matching static flyer', async () => {
  const preview = await previewMemberRelaunch()
  expect(preview).toMatchObject({ count: 2, sender: 'Gestion', sent: false })
  expect(preview).not.toHaveProperty('ids')
  expect(statSync('public' + relaunch.flyer).size).toBe(relaunch.bytes)
  expect(writes()).toHaveLength(0)
  expect(push).not.toHaveBeenCalled()
})

it('rejects added channels, an incorrect phrase, a different sender or a changed audience of the same size', async () => {
  const { review } = await previewMemberRelaunch()
  const input = { review, confirmation: confirmationFor(2) }
  await expect(sendMemberRelaunch({ ...input, ...{ channels: ['email'] } })).rejects.toThrow()
  expect((await sendMemberRelaunch({ ...input, confirmation: 'oui' })).status).toBe('changed')
  auth.mockResolvedValueOnce({ id: 'someone-else' })
  expect((await sendMemberRelaunch(input)).status).toBe('changed')
  audience = ['a', 'c']
  expect((await sendMemberRelaunch(input)).status).toBe('changed')
  expect(writes()).toHaveLength(0)
  expect(push).not.toHaveBeenCalled()
})

it('does not deliver the relaunch through alternative forms', async () => {
  const result = await sendAnimationMessage({ audience: 'all', templateId: 'news', channels: ['email'], title: relaunch.title, body: 'Brouillon précédent' })
  expect(result.status).toBe('invalid')
  await expect(sendInternalMessageToAllUsers({ title: 'Autre titre', description: relaunch.body })).rejects.toThrow('relance des membres')
  expect(query).not.toHaveBeenCalled()
})

it('delivers once to individual conversations only, with one alert per conversation and no email', async () => {
  const { review } = await previewMemberRelaunch()
  const input = { review, confirmation: confirmationFor(2) }
  expect(await sendMemberRelaunch(input)).toEqual({ status: 'sent', count: 2 })
  expect((await sendMemberRelaunch(input)).status).toBe('already')
  const inserted = writes().filter(([s]) => s.includes('INSERT INTO messages'))
  expect(inserted).toHaveLength(1)
  expect(inserted[0][1]).toEqual([['old', expect.any(String)], 'admin', relaunch.body, relaunch.flyer, relaunch.bytes])
  const alerts = writes().filter(([s]) => s.includes('INSERT INTO notifications'))
  expect(alerts).toHaveLength(1)
  expect(push).toHaveBeenCalledTimes(1)
  expect(push).toHaveBeenCalledWith('a', 'admin_broadcast', '/messages/old')
  expect(alerts[0][1]).toEqual([['a', 'b'], inserted[0][1][0], relaunch.title, relaunch.alert, 'admin'])
  expect(query.mock.calls.map(([s]) => s).join(' ')).not.toMatch(/email_/)
})

it('never replays the campaign after a device delivery failure', async () => {
  push.mockRejectedValue(new Error('hors ligne'))
  const { review } = await previewMemberRelaunch()
  const input = { review, confirmation: confirmationFor(2) }
  expect((await sendMemberRelaunch(input)).status).toBe('sent')
  expect((await sendMemberRelaunch(input)).status).toBe('already')
  expect(push).toHaveBeenCalledTimes(1)
})
