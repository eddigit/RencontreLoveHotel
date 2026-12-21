import { afterEach, expect, it, vi } from 'vitest'
import { randomBytes } from 'node:crypto'
import { sendModeratorActivation } from '@/lib/verification-email'

const sendMail = vi.hoisted(() => vi.fn())
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail }) } }))
afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetAllMocks()
})

it('only mails one recipient, using a private fragment on the Joug domain', async () => {
  const email = 'invited@example.test'
  for (const name of ['SMTP_USER', 'SMTP_HOST', 'SMTP_PASS', 'SMTP_PORT']) vi.stubEnv(name, 'test')
  vi.stubEnv('NEXTAUTH_URL', 'https://rencontrelovehotel.com')
  const token = randomBytes(32).toString('base64url')
  sendMail.mockResolvedValue({ accepted: [email], rejected: [] })
  await sendModeratorActivation(email, token)
  const [message] = sendMail.mock.calls[0]
  expect(message.to).toBe(email)
  expect(message.cc).toBeUndefined()
  expect(message.bcc).toBeUndefined()
  const url = new URL(message.html.match(/href="([^"]+)"/)[1])
  expect(url.origin).toBe('https://jougrencontre.com')
  expect(url.pathname).toBe('/activation')
  expect(url.search).toBe('')
  expect(url.hash).toBe('#invitation=' + token)
  expect(message.text).toContain(url.href)
  expect(message.subject).not.toContain(token)
  expect(message.text).toContain('24 heures')
  vi.stubEnv('NEXTAUTH_URL', 'https://untrusted.example.test')
  await expect(sendModeratorActivation(email, token)).rejects.toThrow('Domaine')
  expect(sendMail).toHaveBeenCalledTimes(1)
})
