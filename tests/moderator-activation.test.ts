import { randomBytes, randomUUID } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { compare } from 'bcryptjs'

const { query, transaction, requireAdmin, mail } = vi.hoisted(() => ({
  query: vi.fn(), transaction: vi.fn(), requireAdmin: vi.fn(), mail: vi.fn()
}))
vi.mock('@/lib/db', () => ({ sql: { query }, withTransaction: transaction }))
vi.mock('@/lib/server-auth', () => ({ requireAdmin }))
vi.mock('@/lib/verification-email', () => ({ sendModeratorActivation: mail }))

import { activateModerator, newActivation, pendingModerator } from '@/lib/moderator-activation'
import { inviteModerator, pendingInvitations } from '@/actions/moderator-invitations'
import { LEGAL_POLICY_VERSIONS } from '@/lib/legal-policy'
import { isPublicPath } from '@/lib/route-access'

const id = randomUUID()
const email = 'invited@example.test'
const consent = { adult: true, terms: true, antiSolicitation: true, versions: LEGAL_POLICY_VERSIONS }
function form(token: string) {
  return { token, name: 'Soleil', password: randomBytes(20).toString('hex') + 'aB7', consent }
}

describe('moderator activation', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    transaction.mockImplementation(callback => callback({ query }))
  })

  it('only exposes the form and its exact redemption endpoint to visitors', () => {
    expect(isPublicPath('/activation')).toBe(true)
    expect(isPublicPath('/api/account/activate-moderator')).toBe(true)
    expect(isPublicPath('/api/account/activate-moderator/other')).toBe(false)
    expect(isPublicPath('/admin/equipe')).toBe(false)
  })

  it('does not disclose addresses or issue invitations to non-administrators', async () => {
    requireAdmin.mockRejectedValue(new Error('admin'))
    await expect(pendingInvitations()).rejects.toThrow('admin')
    await expect(inviteModerator(id, false)).rejects.toThrow('admin')
    expect(query).not.toHaveBeenCalled()
    expect(mail).not.toHaveBeenCalled()
  })

  it('reserves one personal link for a pending moderator only', async () => {
    query.mockResolvedValueOnce({ rows: [{ email }] }).mockResolvedValueOnce({ rowCount: 1 }).mockResolvedValueOnce({ rowCount: 1 })
    expect(await inviteModerator(id, false)).toBe(true)
    expect(query.mock.calls[0][0]).toContain(pendingModerator)
    expect(query.mock.calls[0][0]).toContain('FOR UPDATE')
    expect(mail).toHaveBeenCalledTimes(1)
    expect(mail.mock.calls[0][0]).toBe(email)
    expect(JSON.stringify(query.mock.calls)).not.toContain(mail.mock.calls[0][1])
    query.mockResolvedValueOnce({ rows: [] })
    expect(await inviteModerator(id, false)).toBe(false)
    expect(mail).toHaveBeenCalledTimes(1)
  })

  it('rejects expired links, weak passwords, missing consent and client-supplied roles', async () => {
    const input = form(newActivation(id, email).token)
    for (const overwrite of [{ role: 'admin' }, { password: 'a' }, { consent: { ...consent, adult: false } },
      { consent: { ...consent, versions: { ...consent.versions, terms: 'obsolete' } } }]) {
      expect(await activateModerator({ ...input, ...overwrite })).toBe(false)
    }
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 86_400_001)
    try { expect(await activateModerator(input)).toBe(false) } finally { now.mockRestore() }
    expect(query).not.toHaveBeenCalled()
  })

  it('binds the fingerprint to the original address and ignores superseded links', async () => {
    const { token, fingerprint } = newActivation(id, email)
    query.mockResolvedValueOnce([{ email: 'changed@example.test', fingerprint }]).mockResolvedValueOnce([{ email, fingerprint }])
    expect(await activateModerator(form(token))).toBe(false)
    expect(await activateModerator(form(newActivation(id, email).token))).toBe(false)
    expect(query).toHaveBeenCalledTimes(2)
  })

  it('consumes the fingerprint with the password and the three acceptances, without writing the role', async () => {
    const { token, fingerprint } = newActivation(id, email)
    query.mockResolvedValueOnce([{ email, fingerprint }]).mockResolvedValueOnce([{ complete: true }]).mockResolvedValueOnce([])
    const input = form(token)
    expect(await activateModerator(input)).toBe(true)
    expect(await activateModerator(input)).toBe(false)
    const [statement, values] = query.mock.calls[1]
    expect(statement).toContain(pendingModerator)
    expect(statement).toContain('email_verification_token = NULL')
    expect(statement).toContain('INSERT INTO legal_acceptances')
    expect(statement).toContain('clock_timestamp()')
    expect(statement.split('WHERE id')[0]).not.toMatch(/role\s*=/)
    expect(await compare(input.password, values[4])).toBe(true)
    expect(JSON.stringify(values)).not.toContain(token)
  })
})
