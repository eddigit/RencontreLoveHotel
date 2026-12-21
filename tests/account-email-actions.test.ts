import { randomBytes } from 'node:crypto'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'

const { current, query, sql, send, compare } = vi.hoisted(() => ({
  current: vi.fn(), query: vi.fn(), sql: vi.fn(), send: vi.fn(), compare: vi.fn()
}))
vi.mock('@/lib/server-auth', () => ({ requireCurrentUser: current }))
vi.mock('@/lib/db', () => ({ sql, withTransaction: (run: any) => run({ query }) }))
vi.mock('@/lib/verification-email', () => ({ sendEmailChangeCode: send }))
vi.mock('bcryptjs', () => ({ compare }))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ success: true }) }))

import { cancelEmailChange, confirmEmailChange, requestEmailChange } from '@/actions/account-email-actions'

const address = 'new@example.test'
const password = randomBytes(16).toString('hex')
const account = { id: 'member-1', email: 'current@example.test', password_hash: 'test-hash' }
let request: { id: string; metadata: { proof: string; attempts: number } }
let code: string

describe('changing the signed-in member’s email', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubEnv('NEXTAUTH_SECRET', randomBytes(32).toString('hex'))
    current.mockResolvedValue({ id: account.id })
    compare.mockResolvedValue(true)
    sql.mockResolvedValue([{ id: 'sent' }])
    send.mockImplementation(async (_to, digits) => { code = digits })
    query.mockImplementation(async (statement: string, values: any[]) => {
      if (statement.includes('FROM users WHERE id')) return { rows: [account] }
      if (statement.includes('COUNT(*)')) return { rows: [{ count: 0 }] }
      if (statement.includes('INSERT INTO email_send_logs')) {
        request = { id: values[0], metadata: JSON.parse(values[3]) }
      }
      if (statement.includes('SELECT id, metadata')) return { rows: [request] }
      return { rows: [], rowCount: 1 }
    })
  })
  afterEach(() => vi.unstubAllEnvs())

  it('requires the current account and accepts neither a client id nor an invalid address', async () => {
    current.mockRejectedValue(new Error('auth'))
    await expect(requestEmailChange(address, password)).rejects.toThrow('auth')
    await expect(confirmEmailChange(address, '123456')).rejects.toThrow('auth')
    await expect(cancelEmailChange(address)).rejects.toThrow('auth')
    expect(query).not.toHaveBeenCalled()
    current.mockResolvedValue({ id: account.id })
    expect((await requestEmailChange('invalid', password)).ok).toBe(false)
    expect((await requestEmailChange(account.email.toUpperCase(), password)).ok).toBe(false)
    compare.mockResolvedValue(false)
    expect((await requestEmailChange(address, password)).ok).toBe(false)
    expect(send).not.toHaveBeenCalled()
  })

  it('requires a separate short-lived code, without writing the code, password or consents', async () => {
    const result = await requestEmailChange(' New@Example.test ', password)
    expect(result).toEqual({ ok: true, email: address })
    expect(send).toHaveBeenCalledWith(address, expect.stringMatching(/^\d{6}$/))
    expect(query.mock.calls[0][1]).toEqual([account.id])
    expect(request.metadata.proof).toMatch(/^[a-f0-9]{64}$/)
    expect(Object.keys(request.metadata).sort()).toEqual(['attempts', 'kind', 'phase', 'proof'])
    expect(JSON.stringify(query.mock.calls)).not.toContain(password)
    expect(query.mock.calls.some(([s]) => s.includes('UPDATE users'))).toBe(false)
    const wrong = code === '000000' ? '000001' : '000000'
    expect((await confirmEmailChange(address, wrong)).ok).toBe(false)
    expect((await confirmEmailChange('elsewhere@example.test', code)).ok).toBe(false)
    expect(query.mock.calls.some(([s]) => s.includes('UPDATE users'))).toBe(false)
    expect(await confirmEmailChange(address, code)).toEqual({ ok: true, email: address })
    const [update, args] = query.mock.calls.find(([s]) => s.includes('UPDATE users'))!
    expect(args).toEqual([account.id, address])
    expect(update).toContain('password_reset_token = NULL')
    expect(update).toContain('lower(email) = $2')
    const lookup = query.mock.calls.find(([s]) => s.includes('SELECT id, metadata'))!
    expect(lookup[0]).toContain("INTERVAL '15 minutes'")
    expect(lookup[0]).toContain('FOR UPDATE')
    expect(lookup[1]).toEqual([account.id, address])
    expect(query.mock.calls.at(-1)?.[0]).toContain('"phase":"used"')
    expect(JSON.stringify(query.mock.calls)).not.toMatch(/email_preferences|email_consent_events/)
  })

  it('refuses missing, cancelled or expired requests and reports failed delivery', async () => {
    send.mockRejectedValueOnce(new Error('smtp'))
    expect((await requestEmailChange(address, password)).ok).toBe(false)
    expect(sql.mock.calls[0][0].join('')).toContain("status = 'error'")
    await cancelEmailChange(address)
    expect(sql.mock.calls.at(-1)?.slice(1)).toEqual([account.id, address])
    query.mockResolvedValueOnce({ rows: [account] }).mockResolvedValueOnce({ rows: [] })
    expect((await confirmEmailChange(address, code || '000000')).ok).toBe(false)
    expect(query.mock.calls.some(([s]) => s.includes('UPDATE users'))).toBe(false)
  })

  it('binds the code to the account credentials and handles conflicts safely', async () => {
    await requestEmailChange(address, password)
    query.mockResolvedValueOnce({ rows: [{ ...account, password_hash: 'changed' }] })
    expect((await confirmEmailChange(address, code)).ok).toBe(false)
    query.mockResolvedValueOnce({ rows: [account] }).mockResolvedValueOnce({ rows: [request] })
      .mockRejectedValueOnce({ code: '23505' })
    expect((await confirmEmailChange(address, code)).ok).toBe(false)
  })
})
