// Only these fixed pairs of SQL aliases may be used, never a caller-provided identifier.
const aliases = {
  member: ['u', 'up'],
  visitor: ['visitor', 'visitor_profile'],
  other: ['other_user', 'other_profile'],
  first: ['u1', 'up1'],
  second: ['u2', 'up2']
} as const

export function verifiedPhotoPredicateSql(source: keyof typeof aliases = 'member') {
  const [user, profile] = aliases[source]
  return `(
  ${profile}.display_profile IS TRUE
  AND NOT COALESCE(${user}.is_banned, FALSE)
  AND COALESCE(${user}.status, 'active') = 'active'
  AND EXISTS (
    SELECT 1 FROM private_photo_verification_requests verification
    WHERE verification.user_id = ${user}.id AND verification.status = 'approved'
      AND verification.pseudonym_snapshot = trim(${user}.name)
      AND verification.identity_kind = CASE
        WHEN lower(${profile}.status) LIKE 'couple%' OR lower(${profile}.gender) LIKE 'couple%' THEN 'couple'
        WHEN lower(${profile}.status) LIKE 'single_%' OR lower(${profile}.gender) IN ('female','male','trans','woman','man') THEN 'solo'
      END
  )
)`
}
