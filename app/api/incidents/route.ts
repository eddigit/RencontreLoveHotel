import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth/next'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import { recordIncident } from '@/lib/incidents'
import { CLICK_VERBS } from '@/lib/report-client-error'
import { rateLimit } from '@/lib/rate-limit'
import { isSyntheticMember } from '@/lib/synthetic-accounts'

const report = z.object({
  type: z.enum(['error', 'rejection', 'render', 'silent-click', 'probe']),
  name: z.string().max(80).optional(),
  message: z.string().max(600).optional(),
  route: z.string().max(400).optional(),
  release: z.string().max(40).optional()
})

class SupervisionProbe extends Error {
  name = 'SupervisionProbe'
}

/** Collects browser errors and buttons that lead nowhere. Public on purpose: sign-in can fail too. */
export async function POST (request: NextRequest) {
  // Vercel overwrites this header, a caller cannot choose it.
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'inconnu'
  if (!rateLimit(`incident:${ip}`, 20, 60_000).success) return new NextResponse(null, { status: 429 })
  const size = Number(request.headers.get('content-length'))
  if (!size || size > 4_000) return new NextResponse(null, { status: 413 })

  const parsed = report.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return new NextResponse(null, { status: 400 })
  const { type, name, message, route, release } = parsed.data
  const session = await getServerSession(authOptions).catch(() => null)
  const memberId = session?.user?.id || null
  // Separate shares: visitors cannot silence what members report.
  if (!rateLimit(memberId ? 'incident:members' : 'incident:visitors', 300, 60_000).success) return new NextResponse(null, { status: 429 })

  if (type === 'probe') {
    if (!isSyntheticMember(memberId)) return new NextResponse(null, { status: 404 })
    throw new SupervisionProbe('Panne serveur provoquée par le contrôle')
  }

  await recordIncident({
    kind: type === 'silent-click' ? 'business' : 'client',
    severity: type === 'silent-click' ? 'P2' : 'P3',
    title: type === 'silent-click'
      ? `Clics répétés sans effet · ${CLICK_VERBS.find(verb => verb === message) || 'bouton'}`
      : `${name || 'Error'} · ${message || ''}`,
    route,
    release: release || 'inconnue',
    memberId,
    fromBrowser: true
  })
  return new NextResponse(null, { status: 204 })
}
