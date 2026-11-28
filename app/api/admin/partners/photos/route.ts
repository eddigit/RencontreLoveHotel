import { randomUUID } from 'crypto'
import { put } from '@vercel/blob'
import sharp from 'sharp'
import { requireAdmin } from '@/lib/server-auth'
import { validateImageUploadFile } from '@/lib/upload-validation'

export const dynamic = 'force-dynamic'

const MAX_WIDTH = 2000

/** Partner venue photos, sent by administrators only, stored resized in the site's media storage. */
export async function POST (request: Request) {
  try {
    await requireAdmin()
  } catch {
    return Response.json({ error: 'Accès administrateur requis' }, { status: 403 })
  }

  const form = await request.formData().catch(() => null)
  const file = form?.get('photo')
  if (!(file instanceof File) || file.size === 0) {
    return Response.json({ error: 'Aucune photo reçue.' }, { status: 400 })
  }
  const validation = await validateImageUploadFile(file)
  if (!validation.ok) return Response.json({ error: validation.error }, { status: 400 })

  try {
    const reduced = await sharp(Buffer.from(await file.arrayBuffer()), { failOn: 'none' })
      .rotate()
      .resize({ width: MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer()
    const blob = await put(`partners/${randomUUID()}.webp`, reduced, { access: 'public', contentType: 'image/webp' })
    return Response.json({ url: blob.url })
  } catch {
    return Response.json({ error: 'La photo n’a pas pu être enregistrée. Réessayez.' }, { status: 500 })
  }
}
