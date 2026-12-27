const exactPublicPaths = new Set([
  '/',
  '/api/account/activate-moderator',
  // The relay proves socket ownership. No member data or media is returned.
  '/api/live-relay',
  // Browser error collector: rate limited, bounded, stores no member content.
  '/api/incidents',
  '/about',
  '/concept',
  '/community-safety',
  '/events',
  '/activation',
  '/forgot-password',
  '/goodbye',
  '/login',
  '/lieux',
  '/loolyyb',
  '/loolyyb-memecoin',
  '/mentions-legales',
  '/partenaires/ne-plus-contacter',
  '/actualites/desinscription',
  '/love-rooms',
  '/publicite',
  '/premium',
  '/privacy',
  '/register',
  '/rencontres',
  '/reset-password',
  '/sw.js',
  '/tarifs-publicite',
  '/terms',
  '/unauthorized',
  '/manifest.webmanifest',
  '/version.json',
  '/verify-email',
  '/verify-email-pending'
])

const publicPrefixes = [
  '/api/auth',
  // Serveur MCP de l'agent : authentifié par jeton dédié (lib/mcp/auth.ts), pas par session.
  '/api/mcp',
  '/api/email/unsubscribe',
  '/api/email/provider-events',
  '/api/verify-email',
  '/api/resend-verification',
  '/api/account/request-password-reset',
  '/api/account/reset-password',
  '/love-rooms/'
]

const protectedPagePrefixes = [
  '/admin',
  '/account',
  '/boite-a-idees',
  '/chatroulette',
  '/lives',
  '/conciergerie',
  '/discover',
  '/en-direct',
  '/humeurs',
  '/matches',
  '/members',
  '/messages',
  '/moderation',
  '/notifications',
  '/onboarding',
  '/partenaires',
  '/profile',
  '/unsubscribe'
]

const authenticatedApiPrefixes = [
  '/api/accept-match',
  '/api/chatroulette',
  '/api/lives',
  '/api/events',
  '/api/messages',
  '/api/notifications',
  '/api/photos',
  '/api/private-album',
  '/api/users'
]

function normalizePath(pathname: string) {
  if (!pathname || pathname === '/') return '/'
  return pathname.endsWith('/') ? pathname.slice(0, -1) : pathname
}

function matchesPrefix(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

export function isPublicPath(pathname: string) {
  const normalized = normalizePath(pathname)
  if (exactPublicPaths.has(normalized)) return true
  if (/^\/events\/[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(normalized)) return true
  return publicPrefixes.some(prefix => matchesPrefix(normalized, prefix))
}

export function isAdminPath(pathname: string) {
  const normalized = normalizePath(pathname)
  return matchesPrefix(normalized, '/admin') || matchesPrefix(normalized, '/api/admin')
}

// New admin pages and all /api/admin endpoints remain administrator-only.
export function isModeratorDashboard(pathname: string) {
  const path = normalizePath(pathname)
  return path === '/admin/moderateur' || path === '/admin/equipe'
}

export function isProtectedPagePath(pathname: string) {
  const normalized = normalizePath(pathname)
  // An exact public page wins over a protected prefix: /partenaires is for
  // members, but /partenaires/ne-plus-contacter (the e-mail opt-out link) is not.
  if (exactPublicPaths.has(normalized)) return false
  return protectedPagePrefixes.some(prefix => matchesPrefix(normalized, prefix))
}

export function isAuthenticatedApiPath(pathname: string) {
  const normalized = normalizePath(pathname)
  return authenticatedApiPrefixes.some(prefix => matchesPrefix(normalized, prefix))
}

export function requiresVerifiedEmail(pathname: string) {
  return isProtectedPagePath(pathname) || isAuthenticatedApiPath(pathname)
}
