import { readFileSync } from 'fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const sessionMock = vi.hoisted(() => vi.fn())
vi.mock('next-auth', () => ({ getServerSession: sessionMock }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/db', () => ({ sql: { query: vi.fn() } }))
vi.mock('@/lib/community-feedback-schema', () => ({ ensureFeedbackSchema: vi.fn() }))
vi.mock('@/lib/notification-service', () => ({ createAppNotificationInternal: vi.fn() }))
vi.mock('@/lib/server-auth', () => ({ requireAdmin: vi.fn() }))
vi.mock('@/lib/user-service', () => ({ getUserByEmail: vi.fn() }))
vi.mock('nodemailer', () => ({ default: { createTransport: vi.fn() } }))

import { getMyCommunityFeedback } from '@/actions/community-feedback-actions'
import { sql } from '@/lib/db'

const query = sql.query as any
beforeEach(() => { query.mockReset(); sessionMock.mockReset() })

describe('idea box page', () => {
  it('is a member page of its own, reached from the header and the bug link', () => {
    const page = readFileSync('app/boite-a-idees/page.tsx', 'utf8')
    const shell = readFileSync('components/site-shell.tsx', 'utf8')
    expect(readFileSync('lib/route-access.ts', 'utf8')).toContain("'/boite-a-idees'")
    expect(shell).toContain("href='/boite-a-idees'")
    expect(shell).toContain('/boite-a-idees?type=bug&from=')
    expect(page).toContain('Support Joug')
    expect(page).toContain('<CommunityFeedbackWidget')
    expect(page).toContain('Mes retours')
    for (const label of ['Une idée', 'Une amélioration', 'Un bug']) expect(page).toContain(label)
  })

  it('refuses to list feedback without a session', async () => {
    sessionMock.mockResolvedValue(null)
    await expect(getMyCommunityFeedback()).rejects.toThrow('connecté')
    expect(query).not.toHaveBeenCalled()
  })

  it('returns only the member’s own feedback with its status, and content-free follow-up counts', async () => {
    sessionMock.mockResolvedValue({ user: { id: 'member-1', email: 'm@example.test' } })
    query
      .mockResolvedValueOnce([{ id: 'f1', kind: 'bug', message: 'Le bouton ne répond pas', status: 'in_progress', created_at: '2026-11-20T10:00:00Z', resolved_at: null }])
      .mockResolvedValueOnce([{ received: 12, in_progress: 2, resolved: 7 }])

    const mine = await getMyCommunityFeedback()
    expect(query.mock.calls[0][0]).toContain('WHERE reporter_id = $1')
    expect(query.mock.calls[0][1]).toEqual(['member-1'])
    expect(query.mock.calls[1][0]).not.toContain('message')
    expect(mine.items[0]).toMatchObject({ id: 'f1', kind: 'bug', status: 'in_progress' })
    expect(mine.followUp).toEqual({ received: 12, inProgress: 2, resolved: 7 })
  })
})

describe('feedback notification workflow', () => {
  it('e-mails the Joug support mailbox for every member feedback, with a link to follow it up', async () => {
    const { feedbackEmailRecipients, SUPPORT_NOTIFICATION_EMAIL } = await import('@/lib/community-feedback-config')
    expect(SUPPORT_NOTIFICATION_EMAIL).toBe('jougworld@gmail.com')
    expect(feedbackEmailRecipients()).toContain('jougworld@gmail.com')
    expect(new Set(feedbackEmailRecipients()).size).toBe(feedbackEmailRecipients().length)

    const action = readFileSync('actions/community-feedback-actions.ts', 'utf8')
    expect(action).toContain('to: feedbackEmailRecipients()')
    expect(action).toContain('/admin/idees`')
  })
})
