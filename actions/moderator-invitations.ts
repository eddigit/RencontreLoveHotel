'use server'

import { requireAdmin } from '@/lib/server-auth'
import { sql } from '@/lib/db'
import { pendingModerator } from '@/lib/moderator-activation'
import { deliverInvitation } from '@/lib/moderator-invitation'

export async function pendingInvitations() {
  await requireAdmin()
  return sql.query<{ id: string; email: string; issued: boolean }[]>(`
    SELECT id, email, email_verification_token IS NOT NULL AS issued FROM users
    WHERE ${pendingModerator} ORDER BY created_at, id`)
}

export async function inviteModerator(id: string, replace: boolean) {
  await requireAdmin()
  try {
    return await deliverInvitation(id, replace)
  } catch {
    return false
  }
}
