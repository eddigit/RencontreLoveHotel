import { isMemberMediaPath } from '@/lib/member-media-path'
/** avatar: the photo shown on the member card; profile: the member's gallery; wall: the community wall; message: images sent in conversations. */
export type AdminPhotoSource = 'avatar' | 'profile' | 'wall' | 'message'

export const ADMIN_PHOTO_SOURCES: AdminPhotoSource[] = ['avatar', 'profile', 'wall', 'message']
export const ADMIN_PHOTO_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** SQL that returns the stored address of one member image, by source. */
export const ADMIN_PHOTO_URL_QUERY: Record<AdminPhotoSource, string> = {
  avatar: "SELECT avatar AS url FROM users WHERE id = $1 AND NULLIF(TRIM(avatar), '') IS NOT NULL LIMIT 1",
  profile: 'SELECT url FROM photos WHERE id = $1 LIMIT 1',
  message: "SELECT url FROM message_attachments WHERE id = $1 AND media_type = 'image' LIMIT 1",
  wall: "SELECT image_url AS url FROM wall_posts WHERE id = $1 AND image_url IS NOT NULL LIMIT 1"
}

/**
 * Only the site's own media storage is ever fetched by the server: an address
 * stored by a member is never trusted to point anywhere else.
 */
export function isManagedMediaUrl (value: unknown): value is string {
  if (typeof value !== 'string') return false
  if (isMemberMediaPath(value)) return true
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && /(^|\.)blob\.vercel-storage\.com$/i.test(url.hostname)
  } catch {
    return false
  }
}

/** Profile photos may also come from Google sign-in; those hosts are fixed and public. */
export function isFetchableImageUrl (source: AdminPhotoSource, value: unknown): value is string {
  if (isManagedMediaUrl(value)) return true
  if (source !== 'avatar' || typeof value !== 'string') return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && /(^|\.)googleusercontent\.com$/i.test(url.hostname)
  } catch {
    return false
  }
}
