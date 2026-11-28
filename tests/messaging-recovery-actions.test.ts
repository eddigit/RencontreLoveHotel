import { beforeEach, describe, expect, it, vi } from 'vitest'

const requireAdminMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/server-auth', () => ({
  requireAdmin: requireAdminMock
}))

vi.mock('@/lib/db', () => ({
  sql: { query: vi.fn() }
}))

import { sql } from '@/lib/db'
import {
  getMessagingRecoveryHistory,
  getMessagingRecoveryStats
} from '@/actions/messaging-recovery-actions'

describe('messaging recovery admin KPIs', () => {
  beforeEach(() => {
    requireAdminMock.mockReset()
    requireAdminMock.mockResolvedValue({ id: 'admin-1', role: 'admin' })
    ;(sql.query as any).mockReset()
  })

  it('requires an administrator before reading messaging activity', async () => {
    requireAdminMock.mockRejectedValue(new Error('Accès administrateur requis'))

    await expect(
      getMessagingRecoveryStats({ scale: 'day', days: 30 })
    ).rejects.toThrow('administrateur')

    expect(sql.query).not.toHaveBeenCalled()
  })

  it('returns member recovery KPIs, comparisons and service activity', async () => {
    ;(sql.query as any)
      .mockResolvedValueOnce([
        {
          created_today: '6',
          created_previous: '4',
          started_today: '5',
          started_previous: '2',
          messages_today: '28',
          messages_previous: '20',
          active_today: '9',
          active_previous: '7',
          responded_today: '3',
          responded_previous: '1',
          accepted_today: '4',
          accepted_previous: '3',
          service_messages_today: '8',
          service_conversations_today: '2'
        }
      ])
      .mockResolvedValueOnce([
        {
          period: '2026-07-13',
          created_conversations: '0',
          started_conversations: '2',
          messages: '10',
          active_conversations: '3',
          responded_conversations: '1',
          accepted_matches: '1'
        },
        {
          period: '2026-07-14',
          created_conversations: '6',
          started_conversations: '5',
          messages: '28',
          active_conversations: '9',
          responded_conversations: '3',
          accepted_matches: '4'
        }
      ])

    const result = await getMessagingRecoveryStats({ scale: 'day', days: 30 })

    expect(result.summary).toEqual({
      createdConversations: 6,
      startedConversations: 5,
      messages: 28,
      activeConversations: 9,
      respondedConversations: 3,
      responseRate: 33.3,
      acceptedMatches: 4
    })
    expect(result.previous.responseRate).toBe(14.3)
    expect(result.service).toEqual({ messages: 8, activeConversations: 2 })
    expect(result.series[0]).toEqual({
      period: '2026-07-13',
      createdConversations: 0,
      startedConversations: 2,
      messages: 10,
      activeConversations: 3,
      respondedConversations: 1,
      responseRate: 33.3,
      acceptedMatches: 1
    })

    expect(sql.query).toHaveBeenCalledTimes(2)
    const summarySql = (sql.query as any).mock.calls[0][0]
    const seriesSql = (sql.query as any).mock.calls[1][0]
    expect(summarySql).toContain('COUNT(DISTINCT cp.user_id)::int AS participant_count')
    expect(summarySql).toContain("BOOL_OR(u.role = 'admin')")
    expect(summarySql).toContain('AS conversation_key')
    expect(summarySql).toContain('GROUP BY ct.conversation_key')
    expect(summarySql).toContain('MIN(mm.created_at) AS first_message_at')
    expect(summarySql).toContain('HAVING COUNT(DISTINCT mm.sender_id) >= 2')
    expect(summarySql).toContain('um.accepted_at')
    expect(seriesSql).toContain('generate_series')
    expect(seriesSql).toContain('COALESCE')
    expect(seriesSql).toContain('COUNT(DISTINCT mm.sender_id) AS sender_count')
    expect((sql.query as any).mock.calls[1][1]).toEqual([30])
  })

  it('clamps the requested history window and surfaces database failures', async () => {
    ;(sql.query as any).mockRejectedValue(new Error('database unavailable'))

    await expect(
      getMessagingRecoveryStats({ scale: 'day', days: 500 })
    ).rejects.toThrow('Impossible de charger les KPI de messagerie')

    expect((sql.query as any).mock.calls[0][1]).toEqual([90])
  })

  it('computes cards from the selected Paris calendar period instead of always today', async () => {
    ;(sql.query as any).mockResolvedValueOnce([{}]).mockResolvedValueOnce([])

    await getMessagingRecoveryStats({ scale: 'week', days: 30 })

    const summarySql = (sql.query as any).mock.calls[0][0]
    expect(summarySql).toContain("DATE_TRUNC('week', timezone('Europe/Paris', CURRENT_TIMESTAMP))")
    expect(summarySql).toContain("INTERVAL '1 week'")
    expect(summarySql).toContain("timezone('Europe/Paris', mm.created_at)")
  })

  it('counts an accepted two-person match as member activity even when one account is admin', async () => {
    ;(sql.query as any).mockResolvedValueOnce([{}]).mockResolvedValueOnce([])

    await getMessagingRecoveryStats({ scale: 'week', days: 30 })

    const summarySql = (sql.query as any).mock.calls[0][0]
    const compactSummarySql = summarySql.replace(/\s+/g, ' ')
    expect(compactSummarySql).toContain('accepted_match_conversations AS')
    expect(compactSummarySql).toContain('cb.participant_count = 2')
    expect(compactSummarySql).toContain(
      'NOT cb.has_admin OR amc.conversation_id IS NOT NULL'
    )
    expect(compactSummarySql).toContain(
      'cb.has_admin AND NOT (cb.participant_count = 2 AND amc.conversation_id IS NOT NULL)'
    )
  })

  it('requires an administrator before reading lifetime messaging history', async () => {
    requireAdminMock.mockRejectedValue(new Error('Accès administrateur requis'))

    await expect(
      getMessagingRecoveryHistory({ scale: 'week' })
    ).rejects.toThrow('administrateur')

    expect(sql.query).not.toHaveBeenCalled()
  })

  it('returns continuous lifetime activity and a recovery signal', async () => {
    ;(sql.query as any)
      .mockResolvedValueOnce([
        {
          starts_at: '2025-01-01',
          period: '2025-01-01',
          messages: '0',
          active_conversations: '0',
          created_conversations: '0',
          accepted_matches: '0'
        },
        {
          starts_at: '2025-01-01',
          period: '2025-01-08',
          messages: '24',
          active_conversations: '5',
          created_conversations: '3',
          accepted_matches: '2'
        }
      ])
      .mockResolvedValueOnce([
        { recent_messages: '100', previous_messages: '80', recent_senders: '12', previous_senders: '9', recent_reciprocal_threads: '6', previous_reciprocal_threads: '4', recent_daily_median: '3', previous_daily_median: '2' }
      ])

    const result = await getMessagingRecoveryHistory({ scale: 'week' })

    expect(result).toEqual({
      startsAt: '2025-01-01',
      trend: {
        status: 'recovering',
        changePercent: 25,
        recentMessages: 100,
        previousMessages: 80
      },
      engagement: { recentSenders: 12, previousSenders: 9, recentReciprocalThreads: 6, previousReciprocalThreads: 4, recentDailyMedian: 3, previousDailyMedian: 2 },
      series: [
        {
          period: '2025-01-01',
          messages: 0,
          activeConversations: 0,
          createdConversations: 0,
          acceptedMatches: 0
        },
        {
          period: '2025-01-08',
          messages: 24,
          activeConversations: 5,
          createdConversations: 3,
          acceptedMatches: 2
        }
      ]
    })

    const historySql = (sql.query as any).mock.calls[0][0]
    const comparisonSql = (sql.query as any).mock.calls[1][0]
    expect(historySql).toContain('generate_series')
    expect(historySql).toContain('MIN(activity_at)')
    expect(historySql).toContain("BOOL_OR(u.role = 'admin')")
    expect(historySql).toContain('COUNT(DISTINCT mm.conversation_key)')
    expect((historySql.match(/WITH\s+conversation_base AS/g) || []).length).toBe(1)
    expect(comparisonSql).toContain('generate_series(1, 60)')
    expect(comparisonSql).toContain('FROM member_messages m CROSS JOIN bounds')
    expect(comparisonSql).toContain("timezone('Europe/Paris', CURRENT_TIMESTAMP)")
  })

  it('keeps zero-baseline trend stable or marks new activity as recovery', async () => {
    ;(sql.query as any)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ recent_messages: '0', previous_messages: '0' }])

    await expect(getMessagingRecoveryHistory()).resolves.toMatchObject({
      startsAt: null,
      trend: { status: 'stable', changePercent: 0 }
    })

    ;(sql.query as any)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ recent_messages: '12', previous_messages: '0' }])

    await expect(getMessagingRecoveryHistory()).resolves.toMatchObject({
      trend: { status: 'recovering', changePercent: 100 }
    })
  })
})

describe('messaging indicator detail', () => {
  it('lists members, dates and volumes for each indicator without ever reading message text', async () => {
    const { readFileSync } = await import('fs')
    const source = readFileSync('actions/messaging-recovery-actions.ts', 'utf8')
    const detail = source.slice(source.indexOf('export async function getMessagingRecoveryDetail'))
    expect(detail).toContain('await requireAdmin()')
    expect(detail).not.toMatch(/m\.content|\bcontent\b/)
    for (const metric of ['createdConversations', 'startedConversations', 'messages', 'activeConversations', 'respondedConversations', 'responseRate', 'service']) {
      expect(source).toContain(`  ${metric}: \``)
    }
    const ui = readFileSync('components/admin-messaging-recovery.tsx', 'utf8')
    expect(ui).toContain("onOpen={() => toggleDetail('messages', 'Messages envoyés')}")
    expect(ui).toContain('<AdminMessagingDetail')
    expect(readFileSync('components/admin-messaging-detail.tsx', 'utf8')).toContain('Le contenu des messages n’est jamais affiché')
  })
})
