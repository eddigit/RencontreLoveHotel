import { NextRequest, NextResponse } from 'next/server'
import { get } from '@vercel/blob'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth'
import { sql } from '@/lib/db'
import { isSafeMemberMediaType, memberMediaPath, pathnameFromMemberMedia, privateMediaToken } from '@/lib/member-media'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const deny = (status: number) => new NextResponse(null, {
  status,
  headers: { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' }
})

type Viewer = { id: string; role: string | null; status: string | null; is_banned: boolean | null }

/**
 * Règles de lecture :
 * - photos de profil et images du mur : tout membre connecté, actif et non banni ;
 * - pièce jointe de message : les participants de la conversation, l'auteur
 *   de l'envoi (aperçu avant envoi) et l'équipe d'administration.
 */
async function canRead(viewer: Viewer, pathname: string, mediaPath: string) {
  if (viewer.role === 'admin') return true
  if (viewer.is_banned || (viewer.status && viewer.status !== 'active')) return false
  const [folder, owner] = pathname.split('/')
  if (folder === 'user-photos' || folder === 'community-wall') return true
  if (folder !== 'message-attachments') return false
  if (owner === viewer.id) return true
  const [row] = await sql.query<Array<{ ok: boolean }>>(
    `SELECT EXISTS (
       SELECT 1 FROM message_attachments a
       JOIN messages m ON m.id = a.message_id
       JOIN conversation_participants cp ON cp.conversation_id = m.conversation_id AND cp.user_id = $2
       WHERE a.url = $1
     ) AS ok`, [mediaPath, viewer.id]
  )
  return Boolean(row?.ok)
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params
  const mediaPath = memberMediaPath(path.join('/'))
  const pathname = pathnameFromMemberMedia(mediaPath)
  if (!pathname) return deny(404)

  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return deny(401)
  const [viewer] = await sql.query<Viewer[]>(
    'SELECT id, role, status, is_banned FROM users WHERE id = $1', [session.user.id]
  )
  if (!viewer || !(await canRead(viewer, pathname, mediaPath))) return deny(404)

  const token = privateMediaToken()
  if (!token) return deny(503)
  const range = request.headers.get('range')
  const result = await get(pathname, {
    access: 'private',
    token,
    ifNoneMatch: request.headers.get('if-none-match') || undefined,
    headers: range ? { range } : undefined
  }).catch(() => null)
  if (!result) return deny(404)

  const headers: Record<string, string> = {
    // Cache du navigateur seulement (jamais d'un intermédiaire partagé).
    'Cache-Control': 'private, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
    // Même ouvert directement, un fichier de membre ne peut rien exécuter.
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
    'Content-Disposition': 'inline',
    'Accept-Ranges': 'bytes',
    Vary: 'Cookie'
  }
  const etag = result.headers.get('etag')
  if (etag) headers.ETag = etag
  if (result.statusCode === 304) return new NextResponse(null, { status: 304, headers })

  const contentType = (result.blob.contentType || '').split(';')[0].trim().toLowerCase()
  if (isSafeMemberMediaType(contentType)) {
    headers['Content-Type'] = contentType
  } else {
    headers['Content-Type'] = 'application/octet-stream'
    headers['Content-Disposition'] = 'attachment'
  }
  const length = result.headers.get('content-length')
  if (length) headers['Content-Length'] = length
  const contentRange = result.headers.get('content-range')
  if (contentRange) headers['Content-Range'] = contentRange
  return new NextResponse(result.stream, { status: contentRange ? 206 : 200, headers })
}
