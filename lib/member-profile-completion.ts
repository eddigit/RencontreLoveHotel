import { sql } from '@/lib/db'
import { calculateProfileCompletion, profileInterests, suggestVerification } from '@/lib/profile-completion'

// The reminder and the account page must lead to the same controls. Only
// existence is needed for album photos, regardless of the visibility chosen.
export async function getMemberProfileCompletion(id: string) {
  const [profile] = await sql`
    SELECT u.name, u.avatar, p.age, p.birthday::text AS birthday, p.location, p.status, p.orientation, p.gender,
      p.bio, p.interests,
      (EXISTS (SELECT 1 FROM photos WHERE user_id = u.id)
       OR EXISTS (SELECT 1 FROM private_album_photos WHERE owner_id = u.id AND mime_type LIKE 'image/%')) AS "hasPhoto",
      (v.interested_in_dating OR v.interested_in_events) AS "hasDatingPreference",
      (m.friendly OR m.romantic OR m.playful OR m.libertine OR m.open_curtains OR m.open_to_other_couples) AS "hasMeetingIntent",
      (SELECT CASE WHEN status = 'pending' AND expires_at <= CURRENT_TIMESTAMP THEN 'expired' ELSE status END
       FROM private_photo_verification_requests WHERE user_id = u.id ORDER BY submitted_at DESC LIMIT 1) AS "verificationStatus"
    FROM users u
    LEFT JOIN user_profiles p ON p.user_id = u.id
    LEFT JOIN user_preferences v ON v.user_id = u.id
    LEFT JOIN user_meeting_types m ON m.user_id = u.id
    WHERE u.id = ${id}
  `
  if (!profile) return null
  const completion = calculateProfileCompletion({
    ...profile,
    interests: profileInterests(profile.interests),
    photoCount: profile.hasPhoto ? 1 : 0
  })
  return { ...completion, showVerification: suggestVerification(completion.missing, profile.verificationStatus) }
}
