import { withTransaction } from '@/lib/db'
import { newActivation, pendingModerator } from '@/lib/moderator-activation'
import { sendModeratorActivation } from '@/lib/verification-email'
import { z } from 'zod'

// The administrator selects a pending account. Never accept a recipient or callback URL from the form.
export async function deliverInvitation(id: string, replace: boolean) {
  if (!z.string().uuid().safeParse(id).success || typeof replace !== 'boolean') return false
  return withTransaction(async client => {
    const { rows } = await client.query<{email: string}>(`
      SELECT email FROM users WHERE id = $1 AND ${pendingModerator}
        AND (email_verification_token IS NOT NULL) = $2 FOR UPDATE`, [id, replace])
    const email = rows[0]?.email
    if (!email || !z.string().email().safeParse(email)) return false
    const { rowCount } = await client.query(`
      INSERT INTO email_send_logs (user_id, email, purpose, status, metadata)
      SELECT $1, $2, 'verification', 'sent', '{"kind":"moderator_activation"}'::jsonb
      WHERE NOT EXISTS (
        SELECT 1 FROM email_send_logs WHERE user_id = $1 AND metadata->>'kind' = 'moderator_activation'
          AND created_at >= NOW() - INTERVAL '5 minutes'
      )`, [id, email])
    if (rowCount !== 1) return false
    const { token, fingerprint } = newActivation(id, email)
    await client.query('UPDATE users SET email_verification_token = $2 WHERE id = $1', [id, fingerprint])
    // An SMTP refusal rolls back the replacement, preserving the previous invitation.
    await sendModeratorActivation(email, token)
    return true
  })
}
