import { sql } from '@/lib/db'
import type { EmailUnsubscribeScope } from '@/lib/news-unsubscribe'

export type EmailConsentKind = 'news' | 'activity' | 'message' | 'match' | 'event'
export type EmailConsentEvent = { kind: EmailConsentKind; granted: boolean }

/** Choix e-mail faits à l'inscription : deux cases facultatives, non cochées par défaut. */
export type RegistrationEmailChoices = { news: boolean; activity: boolean; push?: boolean }

export function normalizeRegistrationEmailChoices (value: unknown): RegistrationEmailChoices | null {
  if (!value || typeof value !== 'object') return null
  const choices = value as Record<string, unknown>
  return { news: choices.news === true, activity: choices.activity === true,
    ...(typeof choices.push === 'boolean' ? { push: choices.push } : {}) }
}

/** Journal horodaté : chaque oui comme chaque non, avec son origine. */
export async function recordEmailConsentEvents (userId: string, events: EmailConsentEvent[], source: string) {
  if (!events.length) return
  const placeholders = events.map((_, index) => `($1, $${index * 2 + 3}, $${index * 2 + 4}, $2)`).join(', ')
  await sql.query(
    `INSERT INTO email_consent_events (user_id, kind, granted, source) VALUES ${placeholders}`,
    [userId, source, ...events.flatMap(event => [event.kind, event.granted])]
  )
}

/** Enregistre les deux choix de l'inscription (oui ou non), sans jamais écraser un réglage existant. */
export async function applyRegistrationEmailChoices (userId: string, choices: RegistrationEmailChoices | null, source: string) {
  if (!choices) return
  // The new form saves the decisions and their evidence atomically. A requested
  // device notification is pending until the browser grants permission at login.
  if (typeof choices.push === 'boolean') {
    await sql.query(`WITH saved AS (
      INSERT INTO email_preferences (
        user_id, campaign_opt_in, campaign_opt_in_at, opted_out_at, source,
        activity_email_consent, activity_email_decided_at, activity_email_source,
        message_email_enabled, match_email_enabled, event_email_enabled, updated_at
      ) VALUES ($1, $2, CASE WHEN $2 THEN now() END, NULL, $4, $3, now(), $4, $3, $3, $3, now())
      ON CONFLICT (user_id) DO NOTHING RETURNING user_id
    ), journal AS (
      INSERT INTO email_consent_events(user_id, kind, granted, source)
      SELECT user_id, kind, granted, $4 FROM saved
      CROSS JOIN (VALUES ('news',$2::boolean),('activity',$3::boolean)) AS choices(kind,granted)
    )
    INSERT INTO communication_prompt_responses(user_id,source,push_requested,completed_at)
      SELECT user_id, $4, $5, CASE WHEN NOT $5 THEN now() END FROM saved
      ON CONFLICT (user_id) DO NOTHING`, [userId, choices.news, choices.activity, source, choices.push])
    return
  }
  const inserted = await sql.query<{ user_id: string }[]>(
    `INSERT INTO email_preferences (
       user_id, campaign_opt_in, campaign_opt_in_at, opted_out_at, source,
       activity_email_consent, activity_email_decided_at, activity_email_source,
       message_email_enabled, match_email_enabled, event_email_enabled, updated_at
     )
     VALUES ($1, $2, CASE WHEN $2 THEN CURRENT_TIMESTAMP END, NULL, $4,
             $3, CURRENT_TIMESTAMP, $4, $3, $3, $3, CURRENT_TIMESTAMP)
     ON CONFLICT (user_id) DO NOTHING
     RETURNING user_id`,
    [userId, choices.news, choices.activity, source]
  )
  if (!inserted.length) return
  await recordEmailConsentEvents(userId, [
    { kind: 'news', granted: choices.news },
    { kind: 'activity', granted: choices.activity }
  ], source)
}

/** Désinscription (lien, un clic, fournisseur) : appliquée et journalisée avec sa date. */
export async function applyEmailUnsubscribe (userId: string, scope: EmailUnsubscribeScope | 'all', source: string) {
  const news = scope === 'news' || scope === 'all'
  const activity = scope === 'activity' || scope === 'all'
  await sql.query(
    `INSERT INTO email_preferences (
       user_id, campaign_opt_in, campaign_opt_in_at, opted_out_at, source,
       activity_email_consent, activity_email_decided_at, activity_email_source,
       message_email_enabled, match_email_enabled, event_email_enabled, updated_at
     )
     VALUES ($1, FALSE, NULL, CASE WHEN $2 THEN CURRENT_TIMESTAMP END, CASE WHEN $2 THEN $4 ELSE 'default' END,
             FALSE, CASE WHEN $3 THEN CURRENT_TIMESTAMP END, CASE WHEN $3 THEN $4 ELSE 'default' END,
             FALSE, FALSE, FALSE, CURRENT_TIMESTAMP)
     ON CONFLICT (user_id) DO UPDATE SET
       campaign_opt_in = CASE WHEN $2 THEN FALSE ELSE email_preferences.campaign_opt_in END,
       campaign_opt_in_at = CASE WHEN $2 THEN NULL ELSE email_preferences.campaign_opt_in_at END,
       opted_out_at = CASE WHEN $2 THEN CURRENT_TIMESTAMP ELSE email_preferences.opted_out_at END,
       source = CASE WHEN $2 THEN $4 ELSE email_preferences.source END,
       activity_email_consent = CASE WHEN $3 THEN FALSE ELSE email_preferences.activity_email_consent END,
       message_email_enabled = CASE WHEN $3 THEN FALSE ELSE email_preferences.message_email_enabled END,
       match_email_enabled = CASE WHEN $3 THEN FALSE ELSE email_preferences.match_email_enabled END,
       event_email_enabled = CASE WHEN $3 THEN FALSE ELSE email_preferences.event_email_enabled END,
       activity_email_decided_at = CASE WHEN $3 THEN CURRENT_TIMESTAMP ELSE email_preferences.activity_email_decided_at END,
       activity_email_source = CASE WHEN $3 THEN $4 ELSE email_preferences.activity_email_source END,
       updated_at = CURRENT_TIMESTAMP`,
    [userId, news, activity, source]
  )
  const events: EmailConsentEvent[] = []
  if (news) events.push({ kind: 'news', granted: false })
  if (activity) events.push({ kind: 'activity', granted: false })
  await recordEmailConsentEvents(userId, events, source)
}

export type SuppressionReason = 'hard_bounce' | 'complaint' | 'provider_blocked'

/** Adresse qui ne reçoit plus rien (rebond définitif, plainte). Une seule ligne par adresse. */
export async function suppressEmailAddress (email: string, reason: SuppressionReason, source: string) {
  const normalized = email.trim().toLowerCase()
  if (!normalized || normalized.length > 320 || !normalized.includes('@')) return false
  const rows = await sql.query<{ id: string }[]>(
    `INSERT INTO email_suppression_list (email, reason, source)
     SELECT $1, $2, $3
     WHERE NOT EXISTS (SELECT 1 FROM email_suppression_list WHERE lower(email) = $1)
     RETURNING id`,
    [normalized, reason, source]
  )
  return rows.length > 0
}

/** Membre (s'il existe) à qui appartient une adresse, pour journaliser une plainte ou une désinscription fournisseur. */
export async function memberIdForEmail (email: string) {
  const rows = await sql.query<{ id: string }[]>(
    'SELECT id FROM users WHERE lower(email) = $1 LIMIT 1',
    [email.trim().toLowerCase()]
  )
  return rows[0]?.id ?? null
}
