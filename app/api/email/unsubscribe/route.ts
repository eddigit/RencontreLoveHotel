import { NextRequest, NextResponse } from 'next/server'
import { applyEmailUnsubscribe } from '@/lib/email-consent'
import { isEmailUnsubscribeScope, verifyEmailUnsubscribeToken } from '@/lib/news-unsubscribe'

export const dynamic = 'force-dynamic'

/**
 * Désinscription en un clic (RFC 8058) : la messagerie du membre appelle cette
 * adresse en POST depuis son bouton « Se désabonner ». Le jeton signé suffit,
 * sans connexion. Un GET (aperçu, scanner de liens) ne change rien.
 */
export async function POST (request: NextRequest) {
  const scopeParam = request.nextUrl.searchParams.get('s') || 'news'
  const scope = isEmailUnsubscribeScope(scopeParam) ? scopeParam : null
  const memberId = scope ? verifyEmailUnsubscribeToken(request.nextUrl.searchParams.get('t'), scope) : null
  if (!scope || !memberId) {
    return NextResponse.json({ ok: false }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
  }
  await applyEmailUnsubscribe(memberId, scope, 'one_click')
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function GET (request: NextRequest) {
  const target = new URL('/actualites/desinscription', request.url)
  request.nextUrl.searchParams.forEach((value, key) => target.searchParams.set(key, value))
  return NextResponse.redirect(target, 303)
}
