import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'fs'

const mocks = vi.hoisted(() => {
  const query = vi.fn()
  const tag: any = vi.fn()
  tag.query = query
  return { tag, query, notify: vi.fn(), email: vi.fn(), track: vi.fn() }
})
vi.mock('@/lib/db', () => ({ sql: mocks.tag, executeQuery: vi.fn(), withTransaction: vi.fn() }))
vi.mock('next-auth/next', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'receiver', role: 'user' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/notification-service', () => ({ createNotificationInternal: mocks.notify }))
vi.mock('@/lib/member-activity-email', () => ({ sendMemberActivityEmail: mocks.email }))
vi.mock('@/lib/product-events', () => ({ trackProductEvent: mocks.track, trackProductEvents: vi.fn() }))

import { acceptMatchRequest, declineMatchRequest, removeMatch } from '@/actions/user-actions'

describe('answering a match request', () => {
  beforeEach(() => {
    for (const mock of [mocks.tag, mocks.query, mocks.notify, mocks.email, mocks.track]) mock.mockReset()
  })

  it('tells the member that an expired request can no longer be accepted', async () => {
    mocks.query.mockResolvedValue([])
    mocks.tag.mockResolvedValue([{ status: 'pending', expired: true }])
    const result = await acceptMatchRequest('requester', 'receiver')
    expect(result).toMatchObject({ success: false, code: 'not_pending' })
    expect(result.error).toContain('expiré')
    expect(mocks.notify).not.toHaveBeenCalled()
  })

  it('does not claim a refusal that changed nothing (rows, not rowCount)', async () => {
    mocks.tag.mockResolvedValueOnce([]).mockResolvedValueOnce([{ status: 'pending', expired: true }])
    await expect(declineMatchRequest('requester', 'receiver')).resolves.toMatchObject({ success: false })
    mocks.tag.mockResolvedValueOnce([{ id: 'match' }])
    await expect(declineMatchRequest('requester', 'receiver')).resolves.toEqual({ success: true })
  })

  it('reports an accepted match even when the notification fails', async () => {
    mocks.query.mockResolvedValue([{ conversation_id: 'conversation' }])
    mocks.notify.mockRejectedValue(new Error('down'))
    await expect(acceptMatchRequest('requester', 'receiver')).resolves.toEqual({ success: true, conversationId: 'conversation' })
  })

  it('distinguishes a match really removed from nothing to remove', async () => {
    mocks.tag.mockResolvedValueOnce([])
    await expect(removeMatch('receiver', 'other')).resolves.toMatchObject({ message: expect.any(String) })
  })

  it('never offers Accept on an expired request and always shows the outcome', () => {
    const actions = readFileSync('actions/user-actions.ts', 'utf8')
    expect(actions).toContain("THEN 'expired' ELSE status END AS status")
    expect(actions).not.toContain('(result as any).rowCount')
    const page = readFileSync('app/profile/[id]/page.tsx', 'utf8')
    expect(page).toContain("matchStatus.status === 'expired'")
    expect(page).not.toContain('acceptMatchRequest')
    expect(readFileSync('components/match-request-decision.tsx', 'utf8')).toContain("role='alert'")
  })
})
