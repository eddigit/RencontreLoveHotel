'use server'

import { requireModerator } from '@/lib/moderation-auth'
import { sql } from '@/lib/db'

export async function getStaffMemberActivityDates(memberId: string) {
  await requireModerator()
  const [row] = await sql`
    SELECT u.last_seen_at,
      (SELECT max(created_at) FROM auth_logs
       WHERE user_id = u.id AND event = 'sign_in_success') AS signed_in_at
    FROM users u WHERE u.id = ${memberId}
  `
  if (!row) throw new Error('Membre introuvable')
  return {
    login: row.signed_in_at ? new Date(row.signed_in_at).toISOString() : null,
    activity: row.last_seen_at ? new Date(row.last_seen_at).toISOString() : null
  }
}
