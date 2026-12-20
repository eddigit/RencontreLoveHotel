'use server'

import { z } from 'zod'
import { sql, withTransaction } from '@/lib/db'
import { requireCurrentUser } from '@/lib/server-auth'

// A previous decision in the profile, a withdrawal or a block takes precedence.
// In particular, account activity e-mails are never bundled with news.
const canAskNews = `ep.opted_out_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM email_consent_events e WHERE e.user_id=u.id AND e.kind='news')
  AND COALESCE(ep.source,'default') NOT IN ('registration','registration_google','member_settings','communication_prompt')
  AND NOT EXISTS (SELECT 1 FROM email_suppression_list s WHERE lower(s.email)=lower(u.email))`

export async function getCommunicationPrompt () {
  const { id } = await requireCurrentUser()
  const [row] = await sql.query<{ ask_news: boolean; ask_push: boolean; pending: boolean }[]>(`
    SELECT (p.user_id IS NULL AND ${canAskNews}) AS ask_news,
      NOT EXISTS (SELECT 1 FROM push_subscriptions ps WHERE ps.user_id=u.id) AS ask_push,
      (p.user_id IS NOT NULL AND p.push_requested) AS pending
    FROM users u LEFT JOIN communication_prompt_responses p ON p.user_id=u.id
    LEFT JOIN email_preferences ep ON ep.user_id=u.id
    WHERE u.id=$1 AND p.completed_at IS NULL AND COALESCE(u.status,'active')='active'
      AND NOT COALESCE(u.is_banned,false)`, [id])
  if (!row || (!row.ask_news && !row.ask_push)) return null
  return { userId: id, news: row.ask_news, push: row.ask_push, pending: row.pending }
}

const decision = z.object({
  userId: z.string().uuid(),
  news: z.boolean().nullable(),
  push: z.boolean()
}).strict()

export async function saveCommunicationPrompt (input: z.infer<typeof decision>) {
  const { id } = await requireCurrentUser()
  const choice = decision.parse(input)
  if (choice.userId !== id) throw new Error('Session modifiée')
  return withTransaction(async db => {
    // One response per account, including refusal. A second tab cannot replay a choice.
    const { rows } = await db.query(`
      INSERT INTO communication_prompt_responses(user_id,source,push_requested,completed_at)
      SELECT id,'login',$2,now() FROM users WHERE id=$1
        AND COALESCE(status,'active')='active' AND NOT COALESCE(is_banned,false)
      ON CONFLICT (user_id) DO UPDATE SET completed_at=now()
        WHERE communication_prompt_responses.completed_at IS NULL
      RETURNING source`, [id, choice.push])
    if (!rows.length) return { saved: false }
    if (choice.news !== null && rows[0].source === 'login') {
      // Recheck on write so a newer unsubscribe wins. Preserve every activity setting.
      const saved = await db.query(`WITH changed AS (
        INSERT INTO email_preferences(user_id,campaign_opt_in,campaign_opt_in_at,opted_out_at,source,updated_at)
        SELECT u.id,$2,CASE WHEN $2 THEN now() END,CASE WHEN NOT $2 THEN now() END,'communication_prompt',now()
        FROM users u LEFT JOIN email_preferences ep ON ep.user_id=u.id
        WHERE u.id=$1 AND ${canAskNews}
        ON CONFLICT (user_id) DO UPDATE SET
          campaign_opt_in=EXCLUDED.campaign_opt_in,campaign_opt_in_at=EXCLUDED.campaign_opt_in_at,
          opted_out_at=EXCLUDED.opted_out_at,source=EXCLUDED.source,updated_at=now()
        WHERE email_preferences.opted_out_at IS NULL
          AND email_preferences.source NOT IN ('registration','registration_google','member_settings','communication_prompt')
        RETURNING user_id
      )
      INSERT INTO email_consent_events(user_id,kind,granted,source)
        SELECT user_id,'news',$2,'communication_prompt' FROM changed`, [id, choice.news])
      if (saved.rowCount !== 1) return { saved: false }
    }
    return { saved: true }
  })
}
