import { createHmac, timingSafeEqual } from 'crypto'

const MEMBER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function secret () {
  return process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET || ''
}

function sign (memberId: string, key: string) {
  return createHmac('sha256', key).update(`news-unsubscribe:${memberId}`).digest('base64url')
}

/** `<member id>.<HMAC>`: lets a member stop news e-mails from the e-mail itself, without signing in. */
export function createNewsUnsubscribeToken (memberId: string) {
  const key = secret()
  if (!key || !MEMBER_ID.test(memberId)) return null
  return `${memberId.toLowerCase()}.${sign(memberId.toLowerCase(), key)}`
}

/** The member the token was issued for, or null when it is missing or altered. */
export function verifyNewsUnsubscribeToken (token: unknown) {
  const key = secret()
  if (!key || typeof token !== 'string' || token.length > 200) return null
  const [memberId, mac, ...rest] = token.split('.')
  if (!memberId || !mac || rest.length || !MEMBER_ID.test(memberId) || memberId !== memberId.toLowerCase()) return null
  const expected = Buffer.from(sign(memberId, key))
  const given = Buffer.from(mac)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
  return memberId
}

export function newsUnsubscribeUrl (memberId: string, base: string) {
  const token = createNewsUnsubscribeToken(memberId)
  const root = base.replace(/\/+$/, '')
  return token ? `${root}/actualites/desinscription?t=${encodeURIComponent(token)}` : `${root}/profile?tab=emails`
}
