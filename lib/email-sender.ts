/**
 * Expéditeur de tout e-mail envoyé à un membre. Le nom affiché reste neutre :
 * dans une boîte partagée, rien ne doit révéler la nature du site.
 */
export const MEMBER_EMAIL_SENDER_NAME = 'Joug'

export function memberMailFrom () {
  const address = (process.env.SMTP_FROM || 'noreply@rencontrelovehotel.com').trim()
  const bare = address.match(/<([^>]+)>/)?.[1] || address
  return { name: MEMBER_EMAIL_SENDER_NAME, address: bare }
}

/** Rejet définitif renvoyé tout de suite par le serveur d'envoi (adresse inexistante…). */
export function isHardBounceError (error: unknown) {
  if (!error || typeof error !== 'object') return false
  const { responseCode, response } = error as { responseCode?: number; response?: string }
  if (responseCode === 550 || responseCode === 551 || responseCode === 553) return true
  return typeof response === 'string' && /\b5\.1\.(1|2|3|10)\b/.test(response)
}
