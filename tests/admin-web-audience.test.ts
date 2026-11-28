import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const requireAdminMock = vi.hoisted(() => vi.fn())
vi.mock('@/lib/server-auth', () => ({ requireAdmin: requireAdminMock }))

import { getAdminWebAudience } from '@/actions/admin-web-audience-actions'

const fetchMock = vi.fn()

beforeEach(() => {
  requireAdminMock.mockReset()
  requireAdminMock.mockResolvedValue({ id: 'admin', role: 'admin' })
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => { vi.unstubAllGlobals(); delete process.env.VERCEL_ACCESS_TOKEN })

describe('admin web audience', () => {
  it('requires admin access and calls nothing without a token', async () => {
    requireAdminMock.mockRejectedValueOnce(new Error('Accès administrateur requis'))
    await expect(getAdminWebAudience()).rejects.toThrow('administrateur')
    expect(await getAdminWebAudience(7)).toMatchObject({ status: 'missing_token', visitors: null, pageviews: null })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reads totals, pages and sources from Vercel', async () => {
    process.env.VERCEL_ACCESS_TOKEN = 'test-token'
    const reply = (data: unknown) => ({ ok: true, json: async () => ({ version: 1, data }) })
    fetchMock
      .mockResolvedValueOnce(reply({ visitors: 56, pageviews: 588 }))
      .mockResolvedValueOnce(reply([{ requestPath: '/', visitors: 40, pageviews: 75 }]))
      .mockResolvedValueOnce(reply([{ referrerHostname: '', visitors: 59, pageviews: 774 }]))

    const audience = await getAdminWebAudience(7)
    expect(audience).toMatchObject({ status: 'ok', periodDays: 7, visitors: 56, pageviews: 588 })
    expect(audience.topPages[0]).toEqual({ label: '/', visitors: 40, pageviews: 75 })
    expect(audience.topSources[0].label).toBe('Accès direct')
    expect(fetchMock.mock.calls[0][0]).toContain('/v1/query/web-analytics/visits/count?')
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer test-token')
  })

  it('never shows zeros as real figures when Vercel does not answer', async () => {
    process.env.VERCEL_ACCESS_TOKEN = 'test-token'
    fetchMock.mockResolvedValue({ ok: false, status: 403, json: async () => ({}) })
    expect(await getAdminWebAudience(30)).toMatchObject({ status: 'unavailable', visitors: null, pageviews: null })
  })
})
