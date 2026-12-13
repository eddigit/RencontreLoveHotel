'use server'

import { sql } from '@/lib/db'
import { requireAdmin } from '@/lib/server-auth'
import { ADMIN_PHOTO_SOURCES, type AdminPhotoSource } from '@/lib/admin-photo-gallery'

export type AdminGalleryPhoto = {
  id: string
  source: AdminPhotoSource
  memberId: string | null
  memberName: string | null
  memberActive: boolean
  isPrimary: boolean
  createdAt: string | null
}

export type AdminPhotoGallery = {
  items: AdminGalleryPhoto[]
  total: number
  page: number
  pageSize: number
}

const PAGE_SIZE = 60

/**
 * Every image members have shown or sent (profile photo, gallery, wall and
 * messages), newest first,
 * for moderation. Image addresses never leave the server: the page shows
 * reduced copies served by the admin-only thumbnail route.
 */
export async function getAdminPhotoGallery (input: { page?: number; source?: AdminPhotoSource | 'all' } = {}): Promise<AdminPhotoGallery> {
  await requireAdmin()

  const page = Math.max(0, Math.floor(Number(input.page) || 0))
  const source = ADMIN_PHOTO_SOURCES.includes(input.source as AdminPhotoSource) ? input.source as AdminPhotoSource : 'all'
  // The avatar is listed only when it is not already one of the member's gallery photos.
  const media = `
    SELECT u.id, 'avatar' AS source, u.id AS user_id, true AS is_primary, COALESCE(u.updated_at, u.created_at) AS created_at
    FROM users u
    WHERE NULLIF(TRIM(u.avatar), '') IS NOT NULL
      AND (u.avatar ~* '^https://([a-z0-9-]+\\.)*(blob\\.vercel-storage\\.com|googleusercontent\\.com)/'
        OR u.avatar LIKE '/api/media/user-photos/%')
      AND NOT EXISTS (SELECT 1 FROM photos own WHERE own.user_id = u.id AND own.url = u.avatar)
    UNION ALL
    SELECT p.id, 'profile' AS source, p.user_id, COALESCE(p.is_primary, false) AS is_primary, p.created_at
    FROM photos p
    WHERE NULLIF(TRIM(p.url), '') IS NOT NULL
    UNION ALL
    SELECT ma.id, 'message' AS source, m.sender_id AS user_id, false AS is_primary, ma.created_at
    FROM message_attachments ma
    JOIN messages m ON m.id = ma.message_id
    WHERE ma.media_type = 'image'
    UNION ALL
    SELECT wp.id, 'wall' AS source, wp.user_id, false AS is_primary, wp.created_at
    FROM wall_posts wp
    WHERE NULLIF(TRIM(wp.image_url), '') IS NOT NULL
  `

  const rows = await sql.query<any[]>(`
    SELECT media.id, media.source, media.user_id, media.is_primary, media.created_at,
           u.name AS member_name,
           (COALESCE(u.status, 'active') = 'active' AND COALESCE(u.is_banned, false) = false) AS member_active,
           COUNT(*) OVER()::int AS total
    FROM (${media}) media
    LEFT JOIN users u ON u.id = media.user_id
    WHERE ($1 = 'all' OR media.source = $1)
    ORDER BY media.created_at DESC NULLS LAST, media.id
    LIMIT $2 OFFSET $3
  `, [source, PAGE_SIZE, page * PAGE_SIZE])

  return {
    items: rows.map(row => ({
      id: String(row.id),
      source: (ADMIN_PHOTO_SOURCES.includes(row.source) ? row.source : 'profile') as AdminPhotoSource,
      memberId: row.user_id ? String(row.user_id) : null,
      memberName: row.member_name ? String(row.member_name) : null,
      memberActive: row.member_active !== false,
      isPrimary: Boolean(row.is_primary),
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : null
    })),
    total: Number(rows[0]?.total || 0),
    page,
    pageSize: PAGE_SIZE
  }
}
