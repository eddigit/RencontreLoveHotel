import { createHmac, timingSafeEqual } from 'crypto'
import nodemailer from 'nodemailer'
import {
  PARTNER_OPTOUT_PATH,
  PARTNER_PUBLIC_BASE_URL,
  isValidEmail,
  normalizeEmail,
  optOutFooterText
} from '@/lib/partners'

// Partner prospecting emails, sent from the Joug Gmail account. Credentials
// come only from PARTNER_SMTP_USER / PARTNER_SMTP_PASS and are never logged.

export type PartnerMailResult =
  | { sent: true }
  | { sent: false; reason: 'smtp_unconfigured' | 'send_failed'; error?: string }

function optOutSecret (): string | null {
  return process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET || null
}

export function isPartnerMailerConfigured (): boolean {
  return Boolean(process.env.PARTNER_SMTP_USER && process.env.PARTNER_SMTP_PASS && optOutSecret())
}

function baseUrl (): string {
  return (process.env.NEXTAUTH_URL || PARTNER_PUBLIC_BASE_URL).replace(/\/+$/, '')
}

function signature (email: string, secret: string): string {
  return createHmac('sha256', secret).update(email).digest('base64url')
}

/** `<email base64url>.<HMAC-SHA256 of the lowercased email>` */
export function createOptOutToken (email: string): string {
  const secret = optOutSecret()
  const normalized = normalizeEmail(email)
  if (!secret) throw new Error('Secret de désinscription non configuré.')
  if (!normalized) throw new Error('Adresse email manquante.')
  return `${Buffer.from(normalized, 'utf8').toString('base64url')}.${signature(normalized, secret)}`
}

/** The lowercased email the token was made for, or null when it was altered. */
export function verifyOptOutToken (token: unknown): string | null {
  const secret = optOutSecret()
  if (!secret || typeof token !== 'string' || token.length > 1000) return null
  const [encoded, mac, ...rest] = token.split('.')
  if (!encoded || !mac || rest.length) return null
  let email: string
  try {
    email = Buffer.from(encoded, 'base64url').toString('utf8')
  } catch {
    return null
  }
  if (email !== email.toLowerCase() || !isValidEmail(email)) return null
  const expected = Buffer.from(signature(email, secret))
  const given = Buffer.from(mac)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
  return email
}

export function optOutUrl (email: string): string {
  return `${baseUrl()}${PARTNER_OPTOUT_PATH}?t=${encodeURIComponent(createOptOutToken(email))}`
}

function escapeHtml (value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Plain text to simple HTML: paragraphs, line breaks and clickable https links. */
export function textToHtml (text: string): string {
  const paragraphs = text.split(/\n{2,}/).map(paragraph => {
    const escaped = escapeHtml(paragraph).replace(/\n/g, '<br>')
    const linked = escaped.replace(/https?:\/\/[^\s<]+/g, url => `<a href="${url}" style="color:#8a6d33">${url}</a>`)
    return `<p style="margin:0 0 14px">${linked}</p>`
  })
  return `<div style="font-family:Georgia,'Times New Roman',serif;font-size:15px;line-height:1.6;color:#1f1f1f;max-width:600px">${paragraphs.join('')}</div>`
}

export function buildPartnerEmail (body: string, unsubscribeUrl: string) {
  const text = `${body.trim()}\n\n${optOutFooterText(unsubscribeUrl)}`
  return { text, html: textToHtml(text) }
}

export type PartnerTransport = { sendMail: (message: Record<string, unknown>) => Promise<unknown> }

export function createPartnerTransport (): PartnerTransport | null {
  if (!isPartnerMailerConfigured()) return null
  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user: process.env.PARTNER_SMTP_USER,
      pass: process.env.PARTNER_SMTP_PASS
    }
  })
}

export async function sendPartnerMail (
  input: { to: string; subject: string; body: string },
  transport: PartnerTransport | null = createPartnerTransport()
): Promise<PartnerMailResult> {
  if (!transport || !isPartnerMailerConfigured()) return { sent: false, reason: 'smtp_unconfigured' }
  const unsubscribeUrl = optOutUrl(input.to)
  const { text, html } = buildPartnerEmail(input.body, unsubscribeUrl)
  try {
    await transport.sendMail({
      from: `"Joug Rencontre" <${process.env.PARTNER_SMTP_USER}>`,
      to: input.to,
      subject: input.subject,
      text,
      html,
      headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>` }
    })
    return { sent: true }
  } catch (error) {
    // Only the provider's message is kept: it never contains the password.
    const message = error instanceof Error ? error.message : 'Erreur inconnue'
    return { sent: false, reason: 'send_failed', error: message.slice(0, 500) }
  }
}
