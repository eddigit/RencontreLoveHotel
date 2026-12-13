// Après un déploiement, un onglet resté ouvert appelle d'anciennes Server Actions.
// Next.js répond alors par une erreur générique côté client ; il suffit de recharger.
const STALE_MARKERS = [
  'An unexpected response was received from the server',
  'Failed to find Server Action',
  'older or newer deployment'
]

export function isStaleDeploymentError (error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  return STALE_MARKERS.some(marker => message.includes(marker))
}

const RELOAD_KEY = 'lhr-stale-reload-at'
const RELOAD_COOLDOWN_MS = 30_000

/** Recharge la page une seule fois (anti-boucle). Retourne true si un rechargement est lancé. */
export function reloadForNewVersion (): boolean {
  if (typeof window === 'undefined') return false
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY) || 0)
    if (Date.now() - last < RELOAD_COOLDOWN_MS) return false
    window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  } catch {
    // stockage indisponible : on recharge quand même une fois
  }
  window.location.reload()
  return true
}
