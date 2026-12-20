'use server'

import { sql } from '@/lib/db'
import { ensurePushSubscriptionSchema, sendDiscreetPush } from '@/lib/push-notifications'
import { requireCurrentUser } from '@/lib/server-auth'

type DeviceSubscription = {
  deviceKind?: unknown
  expectedUserId?: unknown
  endpoint?: unknown
  keys?: { p256dh?: unknown; auth?: unknown }
}

const KEY_PATTERN = /^[A-Za-z0-9_-]{16,200}$/

function validEndpoint (value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 1000) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:'
  } catch {
    return false
  }
}

/** Public half of the server key, needed by the device to subscribe. Null until configured. */
export async function getPushPublicKey (): Promise<string | null> {
  await requireCurrentUser()
  return process.env.VAPID_PUBLIC_KEY || null
}

export async function ownsPushSubscription (endpoint: string) {
  const user = await requireCurrentUser()
  if (!validEndpoint(endpoint)) return false
  const rows = await sql.query('SELECT 1 FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2', [endpoint, user.id])
  return rows.length > 0
}

/** Registers this device for the signed-in member. Re-registering moves the device to them. */
export async function savePushSubscription (subscription: DeviceSubscription) {
  const user = await requireCurrentUser()
  if (subscription?.expectedUserId !== undefined && subscription.expectedUserId !== user.id) throw new Error('Session modifiée')
  const kind = subscription?.deviceKind
  if (kind !== undefined && (typeof kind !== 'string' || !['phone', 'tablet', 'computer', 'unknown'].includes(kind))) throw new Error('Appareil invalide')
  const endpoint = subscription?.endpoint
  const p256dh = subscription?.keys?.p256dh
  const auth = subscription?.keys?.auth
  if (!validEndpoint(endpoint) || typeof p256dh !== 'string' || typeof auth !== 'string' || !KEY_PATTERN.test(p256dh) || !KEY_PATTERN.test(auth)) {
    throw new Error('Abonnement aux notifications invalide')
  }
  await ensurePushSubscriptionSchema()
  await sql.query(`
    INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, device_kind)
    VALUES ($1, $2, $3, $4, ${kind ? '$5' : 'NULL'})
    ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, device_kind = EXCLUDED.device_kind
  `, [endpoint, user.id, p256dh, auth, ...(kind ? [kind] : [])])
  return { success: true }
}

/** Removes this device for the signed-in member only. */
export async function deletePushSubscription (endpoint: unknown) {
  const user = await requireCurrentUser()
  if (!validEndpoint(endpoint)) return { success: false }
  await ensurePushSubscriptionSchema()
  await sql.query('DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2', [endpoint, user.id])
  return { success: true }
}

/** Sends the neutral test notice to the signed-in member's own devices only. */
export async function sendTestPush () {
  const user = await requireCurrentUser()
  return sendDiscreetPush(user.id, 'push_test', '/profile')
}
