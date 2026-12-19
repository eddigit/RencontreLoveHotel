import { withAuth } from "next-auth/middleware"
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server"
import { authenticationPageRedirect, formerAddressRedirect } from "@/lib/canonical-host"
import {
  isAdminPath,
  isModeratorDashboard,
  isAuthenticatedApiPath,
  isProtectedPagePath,
  isPublicPath,
  requiresVerifiedEmail
} from "@/lib/route-access"

const authMiddleware = withAuth(
  function middleware(req) {
    const { token } = req.nextauth
    const { pathname } = req.nextUrl

    if (isAdminPath(pathname)) {
      const moderator = token?.role === 'community_moderator' && token.sub && !token.authBlocked
      if (moderator && (pathname === '/admin' || pathname === '/admin/')) {
        return NextResponse.redirect(new URL('/admin/moderateur', req.url))
      }
      if (!token || token.authBlocked || !token.sub ||
          (token.role !== 'admin' && !(moderator && isModeratorDashboard(pathname)))) {
        if (pathname.startsWith('/api/')) {
          return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }
        return NextResponse.redirect(new URL('/unauthorized', req.url))
      }
    }

    // Routes communautaires - utilisateurs connectés uniquement
    if (isProtectedPagePath(pathname)) {
      if (!token || token.authBlocked || !token.sub) {
        return NextResponse.redirect(new URL('/login', req.url))
      }
      if (requiresVerifiedEmail(pathname) && !token.email_verified) {
        return NextResponse.redirect(new URL('/verify-email-pending', req.url))
      }
    }

    if (isAuthenticatedApiPath(pathname)) {
      if (!token || token.authBlocked || !token.sub) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }
      if (requiresVerifiedEmail(pathname) && !token.email_verified) {
        return NextResponse.json({ error: 'Email verification required' }, { status: 403 })
      }
    }

    return NextResponse.next()
  },
  {
    callbacks: {
      authorized: ({ token, req }) => {
        const { pathname } = req.nextUrl

        if (isPublicPath(pathname)) {
          return true
        }

        // Pour toutes les autres routes, exiger un token
        return Boolean(token?.sub && !token.authBlocked)
      },
    },
  }
)

export default function middleware(req: NextRequest, event: NextFetchEvent) {
  const authPage = authenticationPageRedirect(req.headers.get('host'), req.method, req.nextUrl.pathname, req.nextUrl.search, process.env.NEXTAUTH_URL)
  if (authPage) return NextResponse.redirect(authPage, { status: 307, headers: { 'Cache-Control': 'private, no-store' } })

  const target = formerAddressRedirect({
    host: req.headers.get('host'),
    method: req.method,
    pathname: req.nextUrl.pathname,
    search: req.nextUrl.search,
    canonicalHost: process.env.CANONICAL_HOST
  })
  if (target) return NextResponse.redirect(target, 301)

  return (authMiddleware as unknown as (req: NextRequest, event: NextFetchEvent) => ReturnType<typeof NextResponse.next>)(req, event)
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api/auth (NextAuth routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     */
    '/((?!api/auth|_next/static|_next/image|_vercel/insights(?:/|$)|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
