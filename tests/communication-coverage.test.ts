import { beforeEach, describe, expect, it, vi } from 'vitest'

const requireAdminMock = vi.hoisted(() => vi.fn())
const queryMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/server-auth', () => ({ requireAdmin: requireAdminMock }))
vi.mock('@/lib/db', () => ({ sql: { query: queryMock } }))

import { getCommunicationCoverage } from '@/lib/communication-coverage'

describe('communication coverage', () => {
  beforeEach(() => {
    requireAdminMock.mockReset().mockResolvedValue({ id: 'admin-id', role: 'admin' })
    queryMock.mockReset().mockResolvedValue([{
      active_members: 10,
      push_members: 5,
      push_phone_members: 3,
      push_legacy_members: 1,
      push_devices: 7,
      email_members: 4,
      both_members: 2,
      union_members: 7,
      neither_members: 3,
      consent_review_excluded: 2,
      prompt_responses: 6,
      pending_activations: 2
    }])
  })

  it('requires admin before querying and returns aggregate counts', async () => {
    await expect(getCommunicationCoverage()).resolves.toMatchObject({
      activeMembers: 10,
      pushDevices: 7,
      promptResponses: 6,
      pendingActivations: 2
    })
    expect(requireAdminMock).toHaveBeenCalledOnce()
    expect(queryMock).toHaveBeenCalledWith(expect.stringContaining('WHERE COALESCE(u.status, \'active\') = \'active\''), ['admin-id'])
  })

  it('keeps the query account-level and applies consent/device safeguards', async () => {
    await getCommunicationCoverage()
    const statement = queryMock.mock.calls[0][0] as string
    expect(statement).toContain('u.id <> $1')
    expect(statement).toContain("ORDER BY ece.created_at DESC, ece.granted ASC")
    expect(statement).toContain('ep.campaign_opt_in IS TRUE')
    expect(statement).toContain('ep.campaign_opt_in_at IS NOT NULL')
    expect(statement).toContain('email_suppression_list')
    expect(statement).toContain('COUNT(DISTINCT ps.endpoint)')
    expect(statement).toContain("ps.device_kind = 'phone'")
    expect(statement).toContain('ps.device_kind IS NULL')
    expect(statement).toContain('COUNT(DISTINCT cpr.user_id)')
    expect(statement).toContain('cpr.push_requested IS TRUE')
    expect(statement).toContain('latest_news.granted IS NOT FALSE')
    expect(statement).toContain('push OR email_ok')
    expect(statement).not.toContain('u.email,')
  })

  it('does not turn a failed or empty query into zero coverage', async () => {
    queryMock.mockResolvedValueOnce([])
    await expect(getCommunicationCoverage()).rejects.toThrow('indisponible')
    queryMock.mockRejectedValueOnce(new Error('database down'))
    await expect(getCommunicationCoverage()).rejects.toThrow('database down')
  })
})
