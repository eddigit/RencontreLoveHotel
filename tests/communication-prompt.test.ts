import { beforeEach, expect, it, vi } from 'vitest'
import { getCommunicationPrompt, saveCommunicationPrompt } from '@/actions/communication-prompt'
import { applyRegistrationEmailChoices, normalizeRegistrationEmailChoices } from '@/lib/email-consent'
import { pushDeviceKind } from '@/lib/push-device'
import { LEGAL_POLICY_VERSIONS } from '@/lib/legal-policy'
import { createOAuthRegistrationConsentToken, verifyOAuthRegistrationConsentToken } from '@/lib/oauth-registration-consent'

const { query, auth } = vi.hoisted(() => ({ query: vi.fn(), auth: vi.fn() }))
vi.mock('@/lib/server-auth', () => ({ requireCurrentUser: auth }))
vi.mock('@/lib/db', () => ({ sql: { query }, withTransaction: (run: Function) => run({ query }) }))
const userId = '12345678-4321-4321-8222-123456789012'
beforeEach(() => {
  vi.resetAllMocks()
  auth.mockResolvedValue({ id: userId })
})

it('requires a current account and refuses stale sessions or non-boolean choices', async () => {
  auth.mockRejectedValueOnce(new Error('non connecté'))
  await expect(getCommunicationPrompt()).rejects.toThrow('non connecté')
  await expect(saveCommunicationPrompt({ userId: '12345678-4321-4321-8222-123456789013', news: true, push: true })).rejects.toThrow('Session')
  await expect(saveCommunicationPrompt({ userId, news: 'yes' as any, push: false })).rejects.toThrow()
  expect(query).not.toHaveBeenCalled()
})

it('does not ask again when both channels were decided', async () => {
  query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ ask_news: false, ask_push: false }])
  expect(await getCommunicationPrompt()).toBeNull()
  expect(await getCommunicationPrompt()).toBeNull()
})

it('records a refusal once and leaves activity preferences alone', async () => {
  query.mockResolvedValueOnce({ rows: [{ source: 'login' }] }).mockResolvedValueOnce({ rowCount: 1 }).mockResolvedValueOnce({ rows: [] })
  const decision = { userId, news: false, push: false }
  expect(await saveCommunicationPrompt(decision)).toEqual({ saved: true })
  expect(query.mock.calls[1][1]).toEqual([userId, false])
  expect(query.mock.calls[1][0]).toContain('email_consent_events')
  expect(query.mock.calls[1][0]).not.toMatch(/activity_email_consent|message_email_enabled/)
  expect(await saveCommunicationPrompt(decision)).toEqual({ saved: false })
  expect(query).toHaveBeenCalledTimes(3)
})

it('never changes registered mail choices while completing device activation', async () => {
  query.mockResolvedValueOnce({ rows: [{ source: 'registration_google' }] })
  await saveCommunicationPrompt({ userId, news: true, push: true })
  expect(query).toHaveBeenCalledTimes(1)
  expect(query.mock.calls[0][0]).not.toMatch(/email_preferences|push_subscriptions/)
})

it('preserves independent choices through Google and saves pending activation separately', async () => {
  const choices = { push: true, activity: false, news: true }
  const key = 'fictitious-registration-test'
  const token = createOAuthRegistrationConsentToken({ adult: true, terms: true, antiSolicitation: true, versions: LEGAL_POLICY_VERSIONS, emailChoices: choices }, key)
  const parsed = normalizeRegistrationEmailChoices(verifyOAuthRegistrationConsentToken(token, key)?.emailChoices)
  expect(parsed).toEqual(choices)
  await applyRegistrationEmailChoices(userId, parsed, 'registration_google')
  expect(query).toHaveBeenCalledTimes(1)
  expect(query.mock.calls[0][1]).toEqual([userId, true, false, 'registration_google', true])
  expect(query.mock.calls[0][0]).toContain('communication_prompt_responses')
  expect(query.mock.calls[0][0]).not.toContain('INSERT INTO push_subscriptions')
})

it('does not misclassify tablets or unknown devices as phones', () => {
  expect(pushDeviceKind('Android Mobile', 2)).toBe('phone')
  expect(pushDeviceKind('iPhone', 5)).toBe('phone')
  expect(pushDeviceKind('Macintosh', 5)).toBe('tablet')
  expect(pushDeviceKind('Android', 3)).toBe('tablet')
  expect(pushDeviceKind('Windows NT', 0)).toBe('computer')
  expect(pushDeviceKind('', 0)).toBe('unknown')
})
