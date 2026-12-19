import { beforeEach, describe, expect, it, vi } from 'vitest'

const { session, query, send, notify, transaction } = vi.hoisted(() => ({
  session: vi.fn(), query: vi.fn(), send: vi.fn(), notify: vi.fn(), transaction: vi.fn()
}))
vi.mock('next-auth/next', () => ({ getServerSession: session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/db', () => ({ sql: Object.assign(vi.fn(), { query }), withTransaction: transaction }))
vi.mock('@/lib/notification-service', () => ({ createAppNotificationInternal: send, notifyAdminsInternal: notify }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { isModeratorDashboard } from '@/lib/route-access'
import { getModeratorDashboard, findModerationRecipients, contactOrReportMember, flagForAdmin } from '@/actions/moderator-dashboard'
import { getAllUsers, updateUserByAdmin, deleteUserByAdmin, getOption, setOption } from '@/actions/user-actions'
import { getStaffMemberActivityDates } from '@/actions/member-activity-dates'
import { sendInternalMessageToAllUsers } from '@/actions/notification-actions'
import { getAdminLoginStatus } from '@/actions/admin-stats-actions'
import { applyInvestigationAction, getModerationInvestigation, getOfficialModerationMessages, sendOfficialModerationMessage } from '@/actions/moderation-investigation-actions'

const member = '550e8400-e29b-41d4-a716-446655440002'
const moderator = { id: '550e8400-e29b-41d4-a716-446655440001', role: 'community_moderator' }

describe('moderator dashboard permissions', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    session.mockResolvedValue({ user: moderator })
  })

  it('only exempts the exact moderator and team pages from the administrator requirement', () => {
    expect(isModeratorDashboard('/admin/moderateur/')).toBe(true)
    expect(isModeratorDashboard('/admin/equipe')).toBe(true)
    for (const path of ['/admin/equipe/options', '/api/admin/equipe', '/admin', '/admin/users', '/admin/moderateur/costs', '/admin/stats', '/admin/abonnements', '/api/admin/moderateur']) {
      expect(isModeratorDashboard(path)).toBe(false)
    }
  })

  it('checks current role on every call, including after revocation', async () => {
    query.mockResolvedValueOnce([{}]).mockResolvedValueOnce([])
    await getModeratorDashboard()
    session.mockResolvedValue({ user: { ...moderator, role: 'user' } })
    query.mockClear()
    for (const call of [
      getModeratorDashboard, () => findModerationRecipients('Alice'), () => contactOrReportMember(member, 'message', 'Bonjour Alice'),
      () => flagForAdmin('report', 'report', 'À examiner'), () => sendOfficialModerationMessage('case', 'Bonjour Alice')
    ]) await expect(call()).rejects.toThrow('modération')
    expect(query).not.toHaveBeenCalled()
  })

  it('rejects account changes, technical settings, mass messaging, sanctions and private history before SQL', async () => {
    for (const call of [
      getAllUsers, getAdminLoginStatus, () => getStaffMemberActivityDates(member),
      () => updateUserByAdmin(member, { role: 'admin' }), () => deleteUserByAdmin(member),
      () => getOption('subscription_cost'), () => setOption('server', 'value'),
      () => sendInternalMessageToAllUsers({ title: 'Annonce', description: 'Bonjour à tous' }),
      () => applyInvestigationAction({ investigationId: 'case', action: 'warning', reason: 'Un motif précis' }),
      () => getOfficialModerationMessages('case')
    ]) await expect(call()).rejects.toThrow('administrateur')
    expect(query).not.toHaveBeenCalled()
    expect(transaction).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  })

  it('keeps only explicit metrics and anonymous reports even if new source fields are added', async () => {
    query.mockResolvedValueOnce([{ members: 8, registrations: 1, active: 3, alerts: 2, reports: 1, costs: 45, subscriptions: 8 }])
      .mockResolvedValueOnce([{ kind: 'report', id: 'r', subject: 'Membre-ABC', member_id: member, email: 'private', reason: 'spam', details: 'Déclaration', created_at: 'date' }])
    expect(await getModeratorDashboard()).toEqual({
      members: 8, registrations: 1, active: 3, alerts: 2, reports: 1,
      items: [{ kind: 'report', id: 'r', subject: 'Membre-ABC', reason: 'spam', details: 'Déclaration', createdAt: 'date' }]
    })
    expect(query.mock.calls[1][1]).toEqual([false])
  })

  it('projects nested evidence without conversation IDs or technical fields', async () => {
    query.mockResolvedValueOnce([{ id: 'case', legal_hold: true, automation_enabled: true, alerts: [{
      id: 'a', sourceId: member, conversationId: 'private', evidence: { description: 'Déclaration', reporter: 'private' }
    }] }])
    const detail = await getModerationInvestigation('case')
    expect(detail).not.toHaveProperty('automationEnabled')
    expect(detail).not.toHaveProperty('legalHold')
    expect(JSON.stringify(detail)).not.toMatch(/private|sourceId|conversationId/)
    expect(detail.alerts[0].evidence.description).toEqual('Déclaration')
  })

  it('delivers only to the single eligible member, without arbitrary links or bulk recipients', async () => {
    query.mockResolvedValueOnce([{ id: member }])
    await contactOrReportMember(member, 'message', 'Bonjour Alice')
    expect(send).toHaveBeenCalledOnce()
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ userId: member, createdBy: moderator.id, audience: 'user', link: '/notifications' }))
    query.mockResolvedValueOnce([])
    await expect(contactOrReportMember(member, 'message', 'Bonjour Alice')).rejects.toThrow('indisponible')
    expect(send).toHaveBeenCalledOnce()
  })

  it('creates a report without modifying the member or notifying the reported person', async () => {
    query.mockResolvedValueOnce([{ id: member }]).mockResolvedValueOnce([{ id: 'report' }]).mockResolvedValueOnce([{ id: 'admin', role: 'admin' }])
    await contactOrReportMember(member, 'report', 'Un fait à examiner')
    expect(query.mock.calls[1][0]).toContain('INSERT INTO user_reports')
    expect(send).toHaveBeenCalledOnce()
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ userId: 'admin', link: '/admin/moderateur#signalements' }))
  })

  it('forwards a factual note to administrators without changing the case', async () => {
    query.mockResolvedValueOnce([{ id: 'case' }])
    notify.mockResolvedValueOnce({ notifiedCount: 1 })
    await flagForAdmin('investigation', 'case', 'Faits à vérifier')
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ link: '/moderation/case', description: 'Faits à vérifier', createdBy: moderator.id }))
    expect(query).toHaveBeenCalledOnce()
    expect(query.mock.calls[0][0]).toMatch(/^SELECT/)
  })
})
