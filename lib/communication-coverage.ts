import { sql } from '@/lib/db'
import { requireAdmin } from '@/lib/server-auth'
import { ACTIVE_MEMBER_SQL, CONSENT_JOINS, EMAIL_CONSENT_SQL, NEWS_PROOF_SQL } from '@/lib/animation-audience'

export type CommunicationCoverage = {
  activeMembers: number
  pushMembers: number
  pushPhoneMembers: number
  pushLegacyMembers: number
  pushDevices: number
  emailMembers: number
  bothMembers: number
  unionMembers: number
  neitherMembers: number
  consentReviewExcluded: number
  promptResponses: number
  pendingActivations: number
}

type CommunicationCoverageRow = {
  active_members: number | string
  push_members: number | string
  push_phone_members: number | string
  push_legacy_members: number | string
  push_devices: number | string
  email_members: number | string
  both_members: number | string
  union_members: number | string
  neither_members: number | string
  consent_review_excluded: number | string
  prompt_responses: number | string
  pending_activations: number | string
}

/**
 * Returns account-level communication coverage only. No member identifier or
 * address is selected: the page is deliberately aggregate and server-only.
 */
export async function getCommunicationCoverage(): Promise<CommunicationCoverage> {
  const admin = await requireAdmin()

  const [row] = await sql.query<CommunicationCoverageRow[]>(
    `
      WITH devices AS (
        SELECT ps.user_id, COUNT(DISTINCT ps.endpoint)::int AS device_count,
          bool_or(ps.device_kind = 'phone') AS phone,
          bool_or(ps.device_kind IS NULL OR ps.device_kind = 'unknown') AS unclassified
        FROM push_subscriptions ps GROUP BY ps.user_id
      ), accounts AS (
        SELECT u.id, d.device_count, d.phone, d.unclassified, d.user_id IS NOT NULL AS push,
          (${EMAIL_CONSENT_SQL}) AS email_ok,
          (ep.campaign_opt_in IS TRUE AND ep.opted_out_at IS NULL
            AND NOT (${NEWS_PROOF_SQL})) AS review
        FROM users u
        ${CONSENT_JOINS}
        LEFT JOIN devices d ON d.user_id=u.id
        WHERE ${ACTIVE_MEMBER_SQL}
      )
      SELECT COUNT(*)::int AS active_members,
        COUNT(*) FILTER (WHERE push)::int AS push_members,
        COUNT(*) FILTER (WHERE phone)::int AS push_phone_members,
        COUNT(*) FILTER (WHERE unclassified)::int AS push_legacy_members,
        COALESCE(SUM(device_count),0)::int AS push_devices,
        COUNT(*) FILTER (WHERE email_ok)::int AS email_members,
        COUNT(*) FILTER (WHERE push AND email_ok)::int AS both_members,
        COUNT(*) FILTER (WHERE push OR email_ok)::int AS union_members,
        COUNT(*) FILTER (WHERE NOT (push OR email_ok))::int AS neither_members,
        COUNT(*) FILTER (WHERE review)::int AS consent_review_excluded,
        COUNT(DISTINCT cpr.user_id)::int AS prompt_responses,
        COUNT(*) FILTER (WHERE cpr.completed_at IS NULL AND cpr.push_requested IS TRUE AND NOT push)::int AS pending_activations
      FROM accounts a LEFT JOIN communication_prompt_responses cpr ON cpr.user_id=a.id
    `,
    [admin.id]
  )

  if (!row) throw new Error('Couverture de communication indisponible')

  const number = (value: number | string) => Number(value)
  return {
    activeMembers: number(row.active_members),
    pushMembers: number(row.push_members),
    pushPhoneMembers: number(row.push_phone_members),
    pushLegacyMembers: number(row.push_legacy_members),
    pushDevices: number(row.push_devices),
    emailMembers: number(row.email_members),
    bothMembers: number(row.both_members),
    unionMembers: number(row.union_members),
    neitherMembers: number(row.neither_members),
    consentReviewExcluded: number(row.consent_review_excluded),
    promptResponses: number(row.prompt_responses),
    pendingActivations: number(row.pending_activations)
  }
}
