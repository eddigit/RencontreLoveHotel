/**
 * Adresses des médias de membres (/api/media/…) : fonctions pures, sans
 * accès au stockage, utilisables côté navigateur comme côté serveur.
 */
export const MEMBER_MEDIA_PREFIX = '/api/media/'

/** Dossiers servis par /api/media, chacun avec sa règle d'accès. */
export const MEMBER_MEDIA_FOLDERS = ['user-photos', 'message-attachments', 'community-wall'] as const
export type MemberMediaFolder = typeof MEMBER_MEDIA_FOLDERS[number]

export function memberMediaPath(pathname: string) {
  return `${MEMBER_MEDIA_PREFIX}${pathname.split('/').map(encodeURIComponent).join('/')}`
}

/** Chemin Blob d'une adresse /api/media/…, ou null si ce n'en est pas une. */
export function pathnameFromMemberMedia(value: string): string | null {
  if (!value.startsWith(MEMBER_MEDIA_PREFIX)) return null
  try {
    const pathname = value.slice(MEMBER_MEDIA_PREFIX.length).split('?')[0].split('/').map(decodeURIComponent).join('/')
    if (!pathname || pathname.includes('..') || pathname.startsWith('/')) return null
    const folder = pathname.split('/')[0]
    return (MEMBER_MEDIA_FOLDERS as readonly string[]).includes(folder) ? pathname : null
  } catch {
    return null
  }
}

export function isMemberMediaPath(value: unknown): value is string {
  return typeof value === 'string' && pathnameFromMemberMedia(value) !== null
}

/**
 * Une pièce jointe envoyée par `senderId` doit venir de son propre dossier
 * d'envoi : adresse /api/media/message-attachments/<senderId>/… (stockage
 * privé) ou, pour les envois antérieurs, l'ancienne adresse Blob publique
 * du même dossier. Toute autre adresse (site extérieur, fichier d'un autre
 * membre) est refusée.
 */
export function isOwnMessageAttachment(url: string, senderId: string) {
  const prefix = `message-attachments/${senderId}/`
  const pathname = pathnameFromMemberMedia(url)
  if (pathname) return pathname.startsWith(prefix)
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' &&
      parsed.hostname.endsWith('.public.blob.vercel-storage.com') &&
      decodeURIComponent(parsed.pathname).startsWith(`/${prefix}`)
  } catch {
    return false
  }
}

/**
 * Formats affichables d'un média de membre. Tout autre type (SVG, HTML, PDF…)
 * est refusé à l'envoi et, s'il existait, servi en téléchargement inerte :
 * un fichier envoyé par un membre ne doit jamais s'exécuter sur le site.
 */
export const SAFE_MEMBER_MEDIA_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif',
  'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/wav', 'audio/x-m4a',
  'video/mp4', 'video/webm', 'video/quicktime'
])

export function isSafeMemberMediaType(value: unknown) {
  return typeof value === 'string' && SAFE_MEMBER_MEDIA_TYPES.has(value.split(';')[0].trim().toLowerCase())
}
