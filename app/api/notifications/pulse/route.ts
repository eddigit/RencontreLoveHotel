import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth'
import { sql } from '@/lib/db'

export const dynamic = 'force-dynamic'

/** Changes whenever this member receives or reads a notification. No content is returned. */
export async function GET() {
  const headers = { 'Cache-Control': 'private, no-store' }
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return Response.json({ error: 'Unauthorized' }, { status: 401, headers })
  const [row] = await sql.query<Array<{ pulse: string }>>(
    `SELECT COUNT(*) FILTER (WHERE COALESCE(read, false) = false)::text || '|' ||
       COALESCE(EXTRACT(EPOCH FROM MAX(created_at))::text, '') AS pulse
     FROM notifications WHERE user_id = $1 AND (expires_at IS NULL OR expires_at > NOW())`,
    [session.user.id]
  )
  return Response.json({ pulse: row?.pulse ?? '' }, { headers })
}
