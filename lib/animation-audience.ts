/**
 * Groupes de membres partagés par l'écran Animation et le serveur MCP.
 * Tous les fragments SQL sont écrits ici, jamais fournis par l'appelant.
 * $1 = identifiant de l'expéditeur (exclu des destinataires).
 */
import { eligibleMemberPhotoSql } from '@/lib/member-photo'
import type { AnimationAudience } from '@/lib/animation-templates'

const PROFILE_VALUES = `LOWER(COALESCE(up.gender, '') || ' ' || COALESCE(up.status, ''))`
const IS_COUPLE = `${PROFILE_VALUES} LIKE '%couple%'`
const IS_WOMAN = `${PROFILE_VALUES} ~ '(female|woman|femme)'`
const IS_MAN = `${PROFILE_VALUES} ~ '(male|man|homme)'`
export const HAS_PHOTO = eligibleMemberPhotoSql(
  "COALESCE(primary_photo.url, NULLIF(TRIM(u.avatar), ''))",
  'primary_photo.url IS NOT NULL'
)

/** Same grouping as the admin member statistics (getAdminUserCategory, hasEligibleMemberPhoto). */
export const AUDIENCE_CONDITIONS: Record<AnimationAudience, string> = {
  all: 'TRUE',
  recent: `(u.last_seen_at >= NOW() - INTERVAL '30 days'
    OR EXISTS (
      SELECT 1 FROM member_presence_days mpd
      WHERE mpd.user_id = u.id AND mpd.active_day >= CURRENT_DATE - 30
    ))`,
  couples: `(${IS_COUPLE})`,
  women: `(NOT (${IS_COUPLE}) AND ${IS_WOMAN})`,
  men: `(NOT (${IS_COUPLE}) AND NOT (${IS_WOMAN}) AND ${IS_MAN})`,
  with_photo: `(${HAS_PHOTO})`,
  without_photo: `(NOT (${HAS_PHOTO}))`
}

/** Members the internal channel may reach: active, not banned, not the sender ($1). */
export const ACTIVE_MEMBER_SQL = `COALESCE(u.status, 'active') = 'active'
  AND COALESCE(u.is_banned, false) = false
  AND u.id <> $1`

/**
 * News/marketing e-mail consent, mirroring lib/email-policy.ts for the
 * 'campaign' purpose: explicit opt-in, no opt-out recorded, address not on the
 * suppression list, plus a verified address. Combined with ACTIVE_MEMBER_SQL,
 * banned and inactive accounts are excluded too.
 */
export const EMAIL_CONSENT_SQL = `NULLIF(TRIM(u.email), '') IS NOT NULL
  AND u.email_verified IS TRUE
  AND ep.campaign_opt_in IS TRUE
  AND ep.opted_out_at IS NULL
  AND es.hit IS NULL`

export const AUDIENCE_FROM = `
  FROM users u
  LEFT JOIN LATERAL (
    SELECT profile.gender, profile.status FROM user_profiles profile
    WHERE profile.user_id = u.id
    LIMIT 1
  ) up ON TRUE
  LEFT JOIN LATERAL (
    SELECT p.url FROM photos p
    WHERE p.user_id = u.id AND p.is_primary IS TRUE
    ORDER BY p.created_at DESC, p.id
    LIMIT 1
  ) primary_photo ON TRUE
  LEFT JOIN email_preferences ep ON ep.user_id = u.id
  LEFT JOIN LATERAL (
    SELECT 1 AS hit FROM email_suppression_list s
    WHERE LOWER(s.email) = LOWER(u.email)
    LIMIT 1
  ) es ON TRUE`

export function audienceWhere (audience: AnimationAudience) {
  return `WHERE ${ACTIVE_MEMBER_SQL}
    AND ${AUDIENCE_CONDITIONS[audience]}`
}
