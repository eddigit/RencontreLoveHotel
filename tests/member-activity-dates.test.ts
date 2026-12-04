import { beforeEach, expect, it, vi } from 'vitest'
const { guard, query } = vi.hoisted(() => ({ guard: vi.fn(), query: vi.fn() }))
vi.mock('@/lib/moderation-auth', () => ({ requireModerator: guard }))
vi.mock('@/lib/db', () => ({ sql: query }))
import { getStaffMemberActivityDates } from '@/actions/member-activity-dates'

beforeEach(() => vi.resetAllMocks())
it('checks staff access before reading member activity', async () => {
  guard.mockRejectedValue(new Error('Accès refusé'))
  await expect(getStaffMemberActivityDates('test')).rejects.toThrow()
  expect(query).not.toHaveBeenCalled()
})
it('keeps missing logins distinct from observed presence', async () => {
  const date = '2026-12-04T15:00:00.000Z'
  query.mockResolvedValue([{ signed_in_at: null, last_seen_at: date }])
  await expect(getStaffMemberActivityDates('test')).resolves.toEqual({ login: null, activity: date })
})
