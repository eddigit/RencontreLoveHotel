'use server'

import { sql } from '@/lib/db'
import { requireModerator } from '@/lib/moderation-auth'
import { createAppNotificationInternal, notifyAdminsInternal } from '@/lib/notification-service'
import { reportMember } from '@/actions/member-safety-actions'

// Deliberately independent of the full admin dashboard and its future financial metrics.
export async function getModeratorDashboard() {
  const actor = await requireModerator()
  const [counts] = await sql.query<Array<Record<string, number>>>(`
    SELECT COUNT(*)::int AS members,
      COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS registrations,
      COUNT(*) FILTER (WHERE last_seen_at >= NOW() - INTERVAL '7 days')::int AS active,
      (SELECT COUNT(*)::int FROM moderation_queue q JOIN moderation_investigations i ON i.id = q.investigation_id
       WHERE q.status IN ('new','in_review','escalated') AND i.status <> 'closed') AS alerts,
      (SELECT COUNT(*)::int FROM user_reports WHERE status IN ('new','in_review') AND reason <> 'paid_sexual_solicitation')
      + (SELECT COUNT(*)::int FROM moderation_queue WHERE investigation_id IS NULL AND status IN ('new','in_review','escalated')) AS reports
    FROM users WHERE role = 'user' AND COALESCE(status, 'active') = 'active' AND NOT COALESCE(is_banned, false)
  `, [])
  // Solicitation reports are already in the grouped investigation queue.
  const reports = await sql.query<Array<{
    kind: 'report' | 'alert'; id: string; subject: string; reason: string; details: string | null; created_at: Date; member_id: string | null
  }>>(`
    SELECT 'report' AS kind, id, 'Membre-' || LEFT(reported_id::text, 8) AS subject, reason, details, created_at,
           CASE WHEN $1::boolean THEN reported_id END AS member_id
    FROM user_reports WHERE status IN ('new','in_review') AND reason <> 'paid_sexual_solicitation'
    UNION ALL
    SELECT 'alert', id, COALESCE(subject_pseudonym, 'Membre confidentiel'), reason, excerpt, created_at,
           CASE WHEN $1::boolean THEN user_id END
    FROM moderation_queue WHERE investigation_id IS NULL AND status IN ('new','in_review','escalated')
    ORDER BY created_at DESC LIMIT 100
  `, [actor.role === 'admin'])
  return {
    members: counts.members, registrations: counts.registrations, active: counts.active,
    alerts: counts.alerts, reports: counts.reports,
    items: reports.map(row => ({
      kind: row.kind, id: row.id, subject: row.subject, reason: row.reason, details: row.details, createdAt: row.created_at,
      ...(actor.role === 'admin' ? { memberId: row.member_id } : {})
    }))
  }
}

export async function findModerationRecipients(rawName: string) {
  const actor = await requireModerator()
  const name = rawName.trim()
  if (name.length < 3 || name.length > 80) return []
  const rows = await sql.query<Array<{ id: string; name: string }>>(`
    SELECT id, name FROM users WHERE role = 'user' AND id <> $1 AND COALESCE(status, 'active') = 'active'
      AND NOT COALESCE(is_banned, false)
      AND EXISTS (SELECT 1 FROM user_profiles WHERE user_id = users.id AND display_profile IS TRUE)
      AND POSITION(LOWER($2) IN LOWER(name)) > 0
      AND NOT EXISTS (SELECT 1 FROM user_blocks WHERE
        (blocker_id = users.id AND blocked_id = $1) OR (blocked_id = users.id AND blocker_id = $1))
    ORDER BY LOWER(name), id LIMIT 10
  `, [actor.id, name])
  return rows.map(({ id, name }) => ({ id, name }))
}

export async function contactOrReportMember(memberId: string, mode: 'message' | 'report', text: string) {
  const actor = await requireModerator()
  const content = text.trim()
  if ((mode !== 'message' && mode !== 'report') || content.length < 8 || content.length > 1000) {
    throw new Error('Demande invalide')
  }
  const [member] = await sql.query<Array<{id: string}>>(`
    SELECT id FROM users WHERE id = $1 AND id <> $2 AND role = 'user'
      AND COALESCE(status, 'active') = 'active' AND NOT COALESCE(is_banned, false)
      AND EXISTS (SELECT 1 FROM user_profiles WHERE user_id = users.id AND display_profile IS TRUE)
      AND NOT EXISTS (SELECT 1 FROM user_blocks WHERE
        (blocker_id = $1 AND blocked_id = $2) OR (blocked_id = $1 AND blocker_id = $2))
  `, [memberId, actor.id])
  if (!member) throw new Error('Membre indisponible')
  if (mode === 'report') {
    await reportMember({ targetUserId: member.id, reason: 'other', details: content })
  } else {
    await createAppNotificationInternal({
      userId: member.id, createdBy: actor.id, type: 'moderation_contact', category: 'moderation',
      title: 'Message de la modération Joug', description: content, audience: 'user', link: '/notifications'
    })
  }
  return { success: true }
}

export async function flagForAdmin(kind: 'report' | 'alert' | 'investigation', id: string, text: string) {
  const actor = await requireModerator()
  const description = text.trim()
  if ((kind !== 'report' && kind !== 'alert' && kind !== 'investigation') || description.length < 8 || description.length > 1000) {
    throw new Error('Précisez les faits')
  }
  const [item] = await sql.query<Array<{ id: string }>>(kind === 'report'
    ? "SELECT id FROM user_reports WHERE id = $1 AND status IN ('new','in_review') AND reason <> 'paid_sexual_solicitation'"
    : kind === 'alert'
      ? "SELECT id FROM moderation_queue WHERE id = $1 AND investigation_id IS NULL AND status IN ('new','in_review','escalated')"
      : "SELECT id FROM moderation_investigations WHERE id = $1 AND status <> 'closed'", [id])
  if (!item) throw new Error('Alerte indisponible')
  const result = await notifyAdminsInternal({
    type: 'moderation_alert', title: 'Alerte transmise par la modération', description,
    category: 'moderation', priority: 'high', createdBy: actor.id,
    link: kind !== 'investigation' ? '/admin/moderateur#report-' + item.id : '/moderation/' + item.id,
    metadata: { kind, id: item.id }
  })
  if (!result.notifiedCount) throw new Error('Aucun administrateur disponible')
  return { success: true }
}
