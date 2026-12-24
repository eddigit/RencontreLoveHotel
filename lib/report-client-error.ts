type ClientIncident = { type: 'error' | 'rejection' | 'render' | 'silent-click'; name?: string; message?: string }

/** Only a known verb is sent: a button label may contain a member's name. */
export const CLICK_VERBS = ['accepter', 'refuser', 'envoyer', 'enregistrer', 'valider', 'publier', 'demander', 'supprimer', 'confirmer', 'ajouter', 'modifier', 'continuer', 'se connecter', 'signaler', 'bloquer', 'activer', 'participer', 'rejoindre']

const sent = new Set<string>()

// Not failures of Joug: interrupted navigation, browser extensions, harmless layout notice.
const NOISE = /access control checks|Load failed|Failed to fetch|NetworkError|AbortError|ResizeObserver loop|Script error|extension:\/\/|NEXT_REDIRECT|NEXT_NOT_FOUND/i

/** Sends a browser incident once per page view and cause. Never throws. */
export function reportClientIncident ({ type, name, message }: ClientIncident) {
  try {
    if (NOISE.test(`${name} ${message}`)) return
    const key = [type, name, message, window.location.pathname].join('|')
    if (sent.has(key) || sent.size >= 10) return
    sent.add(key)
    void fetch('/api/incidents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        type,
        name: name?.slice(0, 80),
        message: message?.slice(0, 600),
        route: window.location.pathname.slice(0, 400),
        release: process.env.NEXT_PUBLIC_BUILD_VERSION
      })
    }).catch(() => {})
  } catch { /* Supervision never disturbs the page. */ }
}
