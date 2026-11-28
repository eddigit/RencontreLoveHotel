import sharp from 'sharp'
import { sql } from '@/lib/db'
import { requireAdmin } from '@/lib/server-auth'
import {
  ADMIN_PHOTO_ID_PATTERN,
  ADMIN_PHOTO_URL_QUERY,
  isFetchableImageUrl,
  type AdminPhotoSource
} from '@/lib/admin-photo-gallery'

export const dynamic = 'force-dynamic'

const WIDTHS = { small: 320, large: 1400 } as const
const MAX_SOURCE_BYTES = 15 * 1024 * 1024
const headers = { 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' }

/** Reduced copy of one member image, for administrators only. */
export async function GET (request: Request) {
  try {
    await requireAdmin()
  } catch {
    return Response.json({ error: 'Accès administrateur requis' }, { status: 403 })
  }

  const params = new URL(request.url).searchParams
  const source = params.get('source') as AdminPhotoSource
  const id = params.get('id') || ''
  const width = WIDTHS[params.get('size') === 'large' ? 'large' : 'small']
  if (!(source in ADMIN_PHOTO_URL_QUERY) || !ADMIN_PHOTO_ID_PATTERN.test(id)) {
    return Response.json({ error: 'Image inconnue' }, { status: 400 })
  }

  const [row] = await sql.query<Array<{ url: string | null }>>(ADMIN_PHOTO_URL_QUERY[source], [id])
  if (!row?.url) return Response.json({ error: 'Image introuvable' }, { status: 404 })
  if (!isFetchableImageUrl(source, row.url)) return Response.json({ error: 'Image hors du stockage du site' }, { status: 415 })

  const upstream = await fetch(row.url, { cache: 'no-store' })
  if (!upstream.ok) return Response.json({ error: 'Image indisponible' }, { status: 502 })
  const original = Buffer.from(await upstream.arrayBuffer())
  if (original.byteLength > MAX_SOURCE_BYTES) return Response.json({ error: 'Image trop lourde' }, { status: 413 })

  try {
    const reduced = await sharp(original, { failOn: 'none' })
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: width === WIDTHS.small ? 55 : 78 })
      .toBuffer()
    return new Response(new Uint8Array(reduced), { headers: { ...headers, 'Content-Type': 'image/webp' } })
  } catch {
    return Response.json({ error: 'Format non lisible (vidéo ou fichier abîmé)' }, { status: 415 })
  }
}
