import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'
import { authOptions } from '@/lib/auth'
import { sql } from '@/lib/db'
import { calculateProfileCompletion } from '@/lib/profile-completion'

export async function GET() {
  const id = (await getServerSession(authOptions))?.user?.id
  const headers = { 'Cache-Control': 'private, no-store' }
  if (!id) return NextResponse.json({}, { status: 401, headers })

  const [profile] = await sql`
    SELECT u.name, u.avatar, p.age, p.location, p.status, p.orientation, p.gender,
      p.bio, p.interests,
      (SELECT count(*) FROM photos WHERE user_id = u.id) AS "photoCount",
      (v.interested_in_dating OR v.interested_in_events) AS "hasDatingPreference",
      (m.romantic OR m.playful OR m.libertine OR m.open_curtains) AS "hasMeetingIntent"
    FROM users u
    LEFT JOIN user_profiles p ON p.user_id = u.id
    LEFT JOIN user_preferences v ON v.user_id = u.id
    LEFT JOIN user_meeting_types m ON m.user_id = u.id
    WHERE u.id = ${id}
  `
  if (!profile) return NextResponse.json({}, { status: 404, headers })
  const interests = typeof profile.interests === 'string' ? JSON.parse(profile.interests) : profile.interests
  const { nextActions } = calculateProfileCompletion({ ...profile, interests })
  return NextResponse.json({ nextActions }, { headers })
}
