import { timingSafeEqual } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { applyEmailUnsubscribe, memberIdForEmail, suppressEmailAddress, type SuppressionReason } from '@/lib/email-consent'

export const dynamic = 'force-dynamic'

/**
 * Événements du fournisseur d'envoi (webhook transactionnel Brevo).
 * - rebond définitif, adresse invalide, adresse bloquée : l'adresse ne reçoit plus rien ;
 * - plainte (spam) : plus rien, et refus journalisé pour le membre ;
 * - désinscription chez le fournisseur : refus journalisé pour le membre.
 * Inactif tant que BREVO_WEBHOOK_TOKEN n'est pas défini (jeton Bitwarden).
 */
const SUPPRESS: Record<string, SuppressionReason> = {
  hard_bounce: 'hard_bounce',
  hardBounce: 'hard_bounce',
  invalid_email: 'hard_bounce',
  invalid: 'hard_bounce',
  blocked: 'provider_blocked',
  spam: 'complaint',
  complaint: 'complaint'
}
const COMPLAINT = new Set(['spam', 'complaint'])
const UNSUBSCRIBED = new Set(['unsubscribed', 'unsubscribe'])

function authorized (request: NextRequest) {
  const expected = process.env.BREVO_WEBHOOK_TOKEN?.trim()
  if (!expected) return null
  const header = request.headers.get('authorization') || ''
  const given = header.replace(/^Bearer\s+/i, '').trim() || request.nextUrl.searchParams.get('token') || ''
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

type ProviderEvent = { event?: unknown; email?: unknown }

export async function POST (request: NextRequest) {
  const allowed = authorized(request)
  if (allowed === null) return NextResponse.json({ ok: false, error: 'not_configured' }, { status: 503 })
  if (!allowed) return NextResponse.json({ ok: false }, { status: 401 })

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 })
  }
  const events = (Array.isArray(payload) ? payload : [payload]).slice(0, 500) as ProviderEvent[]
  let handled = 0
  for (const item of events) {
    const event = typeof item?.event === 'string' ? item.event : ''
    const email = typeof item?.email === 'string' ? item.email.trim().toLowerCase() : ''
    if (!event || !email) continue
    const reason = SUPPRESS[event]
    if (reason) await suppressEmailAddress(email, reason, `provider:${event}`)
    if (COMPLAINT.has(event) || UNSUBSCRIBED.has(event)) {
      const memberId = await memberIdForEmail(email)
      if (memberId) await applyEmailUnsubscribe(memberId, 'all', `provider:${event}`)
    }
    if (reason || UNSUBSCRIBED.has(event)) handled += 1
  }
  return NextResponse.json({ ok: true, handled })
}
