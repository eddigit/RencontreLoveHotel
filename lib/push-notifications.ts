import webpush from 'web-push'
import { sql } from '@/lib/db'

let schemaPromise: Promise<void> | undefined

/** One row per device a member allowed. Created on first use; removed when the member leaves. */
export function ensurePushSubscriptionSchema () {
  if (!schemaPromise) {
    schemaPromise = sql.query(`
      CREATE TABLE IF NOT EXISTS push_subscriptions (
        endpoint TEXT PRIMARY KEY,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_success_at TIMESTAMPTZ,
        device_kind TEXT
      );
      CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON push_subscriptions (user_id);
    `, []).then(() => undefined).catch(error => {
      schemaPromise = undefined
      throw error
    })
  }
  return schemaPromise
}

/**
 * Lock-screen text, deliberately neutral: never a name, a photo or a message.
 * Types not listed here create an in-app notification only.
 */
export const DISCREET_PUSH_TEXT: Record<string, string> = {
  new_message: 'Vous avez un nouveau message.',
  match_request: 'Vous avez une nouvelle demande.',
  match_accepted: 'Une de vos demandes a été acceptée.',
  like: 'Votre publication a reçu un « J’aime ».',
  private_album_request: 'Quelqu’un souhaite voir votre album.',
  private_album_granted: 'Un accès à un album vous a été accordé.',
  post_meeting_word: 'Vous avez reçu un mot.',
  admin_broadcast: 'Un message de l’équipe Joug vous attend.',
  official_moderation_message: 'Un message de l’équipe Joug vous attend.',
  moderation_alert: 'Une alerte de modération vous attend.',
  member_report: 'Un signalement vous attend.',
  moderation_appeal: 'Une contestation vous attend.',
  contact_safety_alert: 'Une alerte de sécurité vous attend.',
  community_feedback: 'Un nouveau retour dans la boîte à idées.',
  push_test: 'Ceci est une notification de test : tout fonctionne.'
}

export const PUSH_TITLE = 'Joug'

function siteOrigin () {
  return (process.env.NEXTAUTH_URL || 'https://rencontrelovehotel.com').replace(/\/$/, '')
}

function vapidReady () {
  const publicKey = process.env.VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  if (!publicKey || !privateKey) return false
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:jougworld@gmail.com', publicKey, privateKey)
  return true
}

/** The payload, in the declarative format Safari understands natively, also read by our service worker. */
export function discreetPayload (type: string, link?: string) {
  const body = DISCREET_PUSH_TEXT[type]
  if (!body) return null
  const path = link && link.startsWith('/') ? link : '/notifications'
  return {
    web_push: 8030,
    notification: { title: PUSH_TITLE, body, navigate: `${siteOrigin()}${path}`, lang: 'fr-FR', dir: 'ltr' }
  }
}

/**
 * Sends the neutral notice to every device of a member. Never throws: a push
 * failure must not break the action that created the notification.
 */
export async function sendDiscreetPush (userId: string, type: string, link?: string) {
  const payload = discreetPayload(type, link)
  if (!payload || !vapidReady()) return { sent: 0 }
  try {
    await ensurePushSubscriptionSchema()
    const devices = await sql.query<Array<{ endpoint: string; p256dh: string; auth: string }>>(
      'SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1',
      [userId]
    )
    let sent = 0
    await Promise.all(devices.map(async device => {
      try {
        await webpush.sendNotification(
          { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
          JSON.stringify(payload),
          { TTL: 60 * 60 * 24, urgency: 'normal' }
        )
        sent += 1
        await sql.query('UPDATE push_subscriptions SET last_success_at = CURRENT_TIMESTAMP WHERE endpoint = $1', [device.endpoint])
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode
        if (status === 404 || status === 410) {
          await sql.query('DELETE FROM push_subscriptions WHERE endpoint = $1', [device.endpoint])
        } else {
          console.error('Notification push non envoyée', status ?? '')
        }
      }
    }))
    return { sent }
  } catch (error) {
    console.error('Notifications push indisponibles', error instanceof Error ? error.message : '')
    return { sent: 0 }
  }
}
