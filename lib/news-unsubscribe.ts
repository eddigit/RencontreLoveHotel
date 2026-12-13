import { createHmac, timingSafeEqual } from 'crypto'

const MEMBER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** news = actualités et invitations ; activity = alertes du compte (messages, matchs, événements). */
export type EmailUnsubscribeScope = 'news' | 'activity'

export function isEmailUnsubscribeScope (value: unknown): value is EmailUnsubscribeScope {
  return value === 'news' || value === 'activity'
}

function secret () {
  return process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET || ''
}

function sign (memberId: string, key: string, scope: EmailUnsubscribeScope) {
  // « news » garde l'ancienne signature : les liens déjà envoyés restent valables.
  const subject = scope === 'news' ? `news-unsubscribe:${memberId}` : `email-unsubscribe:${scope}:${memberId}`
  return createHmac('sha256', key).update(subject).digest('base64url')
}

/** `<member id>.<HMAC>`: lets a member stop these e-mails from the e-mail itself, without signing in. */
export function createEmailUnsubscribeToken (memberId: string, scope: EmailUnsubscribeScope) {
  const key = secret()
  if (!key || !MEMBER_ID.test(memberId)) return null
  return `${memberId.toLowerCase()}.${sign(memberId.toLowerCase(), key, scope)}`
}

/** The member the token was issued for, or null when it is missing, altered or for another scope. */
export function verifyEmailUnsubscribeToken (token: unknown, scope: EmailUnsubscribeScope) {
  const key = secret()
  if (!key || typeof token !== 'string' || token.length > 200) return null
  const [memberId, mac, ...rest] = token.split('.')
  if (!memberId || !mac || rest.length || !MEMBER_ID.test(memberId) || memberId !== memberId.toLowerCase()) return null
  const expected = Buffer.from(sign(memberId, key, scope))
  const given = Buffer.from(mac)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
  return memberId
}

export const createNewsUnsubscribeToken = (memberId: string) => createEmailUnsubscribeToken(memberId, 'news')
export const verifyNewsUnsubscribeToken = (token: unknown) => verifyEmailUnsubscribeToken(token, 'news')

/**
 * page : écran de confirmation (un scanner de liens qui l'ouvre ne change rien) ;
 * oneClick : adresse de l'en-tête List-Unsubscribe-Post (RFC 8058), appelée en POST par la messagerie.
 */
export function emailUnsubscribeLinks (memberId: string, base: string, scope: EmailUnsubscribeScope) {
  const token = createEmailUnsubscribeToken(memberId, scope)
  const root = base.replace(/\/+$/, '')
  if (!token) return { page: `${root}/profile?tab=emails`, oneClick: null }
  const query = `t=${encodeURIComponent(token)}${scope === 'news' ? '' : `&s=${scope}`}`
  return {
    page: `${root}/actualites/desinscription?${query}`,
    oneClick: `${root}/api/email/unsubscribe?${query}`
  }
}

export function newsUnsubscribeUrl (memberId: string, base: string) {
  return emailUnsubscribeLinks(memberId, base, 'news').page
}

/** En-têtes de désinscription en un clic, reconnus par Gmail, Outlook, Apple Mail. */
export function unsubscribeHeaders (links: { page: string; oneClick: string | null }): Record<string, string> {
  if (!links.oneClick) return { 'List-Unsubscribe': `<${links.page}>` }
  return {
    'List-Unsubscribe': `<${links.oneClick}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
  }
}
