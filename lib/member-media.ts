import { get, head, put, type PutCommandOptions } from '@vercel/blob'
import { memberMediaPath, pathnameFromMemberMedia } from '@/lib/member-media-path'

export * from '@/lib/member-media-path'

/**
 * Médias des membres (photos de profil, pièces jointes, images du mur) :
 * rangés dans un stockage Blob PRIVÉ et servis uniquement par /api/media/…,
 * qui vérifie la session et les droits à chaque lecture. Une adresse de
 * média copiée hors du site ne montre donc rien à une personne non connectée.
 *
 * Les photos de lieux partenaires et d'événements restent publiques
 * (promotion) et ne passent pas par ici.
 */

export function privateMediaToken() {
  return process.env.MEDIA_PRIVATE_READ_WRITE_TOKEN?.trim() || ''
}

export function privateMediaEnabled() {
  return privateMediaToken().length > 0
}

/**
 * Enregistre un média de membre. Stockage privé si configuré ; sinon,
 * ancien comportement (public), pour ne jamais bloquer un envoi.
 * Renvoie l'adresse à enregistrer en base et à afficher.
 */
export async function putMemberMedia(
  pathname: string,
  body: Parameters<typeof put>[1],
  options: Omit<PutCommandOptions, 'access' | 'token'> = {}
): Promise<{ url: string; private: boolean }> {
  const token = privateMediaToken()
  if (!token) {
    const blob = await put(pathname, body, { ...options, access: 'public' })
    return { url: blob.url, private: false }
  }
  const blob = await put(pathname, body, { addRandomSuffix: true, ...options, access: 'private', token })
  return { url: memberMediaPath(blob.pathname), private: true }
}

/** Métadonnées d'un média privé (taille, type) à partir de son adresse /api/media/…. */
export async function headMemberMedia(value: string) {
  const pathname = pathnameFromMemberMedia(value)
  if (!pathname) return null
  return head(pathname, { token: privateMediaToken() })
}

/**
 * Lecture côté serveur d'un média du site : /api/media/… dans le stockage
 * privé, ou ancienne adresse Blob publique. Renvoie null si introuvable.
 */
export async function readMemberMediaBytes(url: string): Promise<Buffer | null> {
  const pathname = pathnameFromMemberMedia(url)
  if (pathname) {
    const result = await get(pathname, { access: 'private', token: privateMediaToken() }).catch(() => null)
    if (!result || result.statusCode !== 200) return null
    return Buffer.from(await new Response(result.stream).arrayBuffer())
  }
  const response = await fetch(url, { cache: 'no-store' })
  return response.ok ? Buffer.from(await response.arrayBuffer()) : null
}
