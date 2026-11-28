import { OPERATIONAL_CONTACT_EMAIL } from '@/lib/operational-contact'

export const FEEDBACK_RECIPIENT_EMAIL =
  process.env.FEEDBACK_RECIPIENT_EMAIL || OPERATIONAL_CONTACT_EMAIL

/** Joug support mailbox: receives an e-mail for every idea, improvement or bug sent by a member. */
export const SUPPORT_NOTIFICATION_EMAIL =
  process.env.SUPPORT_NOTIFICATION_EMAIL || 'jougworld@gmail.com'

/** Everyone e-mailed when a member sends feedback, without duplicates. */
export function feedbackEmailRecipients() {
  return Array.from(new Set([SUPPORT_NOTIFICATION_EMAIL, FEEDBACK_RECIPIENT_EMAIL].map(email => email.trim().toLowerCase()).filter(Boolean)))
}
