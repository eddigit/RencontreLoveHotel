'use server'

import { newsUnsubscribeUrl } from '@/lib/news-unsubscribe'
import { renewalEmailHtml } from '@/lib/renewal-flyer'
import nodemailer from 'nodemailer'
import { sql } from '@/lib/db'
import { requireAdmin } from '@/lib/server-auth'
import { canSendEmailForPurpose } from '@/lib/email-policy'
import { eligibleMemberPhotoSql } from '@/lib/member-photo'
import {
  sendInternalMessageToAllUsers,
  sendInternalMessageToMembers
} from '@/actions/notification-actions'
import {
  ANIMATION_EMAIL_CAP,
  ANIMATION_EMAIL_RESEND_DAYS,
  findAnimationTemplate,
  isAnimationAudience,
  type AnimationAudience,
  type AnimationChannel
} from '@/lib/animation-templates'

/* ------------------------------------------------------------------------ */
/* Audience SQL. Every fragment below is source-controlled, never user input. */
/* ------------------------------------------------------------------------ */

const PROFILE_VALUES = `LOWER(COALESCE(up.gender, '') || ' ' || COALESCE(up.status, ''))`
const IS_COUPLE = `${PROFILE_VALUES} LIKE '%couple%'`
const IS_WOMAN = `${PROFILE_VALUES} ~ '(female|woman|femme)'`
const IS_MAN = `${PROFILE_VALUES} ~ '(male|man|homme)'`
const HAS_PHOTO = eligibleMemberPhotoSql(
  "COALESCE(primary_photo.url, NULLIF(TRIM(u.avatar), ''))",
  'primary_photo.url IS NOT NULL'
)

/** Same grouping as the admin member statistics (getAdminUserCategory, hasEligibleMemberPhoto). */
const AUDIENCE_CONDITIONS: Record<AnimationAudience, string> = {
  all: 'TRUE',
  recent: `(u.last_seen_at >= NOW() - INTERVAL '30 days'
    OR EXISTS (
      SELECT 1 FROM member_presence_days mpd
      WHERE mpd.user_id = u.id AND mpd.active_day >= CURRENT_DATE - 30
    ))`,
  couples: `(${IS_COUPLE})`,
  women: `(NOT (${IS_COUPLE}) AND ${IS_WOMAN})`,
  men: `(NOT (${IS_COUPLE}) AND NOT (${IS_WOMAN}) AND ${IS_MAN})`,
  with_photo: `(${HAS_PHOTO})`,
  without_photo: `(NOT (${HAS_PHOTO}))`
}

/** Members the internal channel may reach: active, not banned, not the sender ($1). */
const ACTIVE_MEMBER_SQL = `COALESCE(u.status, 'active') = 'active'
  AND COALESCE(u.is_banned, false) = false
  AND u.id <> $1`

/**
 * News/marketing e-mail consent, mirroring lib/email-policy.ts for the
 * 'campaign' purpose: explicit opt-in, no opt-out recorded, address not on the
 * suppression list, plus a verified address. Combined with ACTIVE_MEMBER_SQL,
 * banned and inactive accounts are excluded too.
 */
const EMAIL_CONSENT_SQL = `NULLIF(TRIM(u.email), '') IS NOT NULL
  AND u.email_verified IS TRUE
  AND ep.campaign_opt_in IS TRUE
  AND ep.opted_out_at IS NULL
  AND es.hit IS NULL`

/** $2 is the template id: a member is not e-mailed the same template twice within the window. */
const ALREADY_SENT_SQL = `EXISTS (
  SELECT 1 FROM email_send_logs sl
  WHERE sl.user_id = u.id
    AND sl.status = 'sent'
    AND sl.metadata->>'source' = 'animation'
    AND sl.metadata->>'templateId' = $2
    AND sl.created_at >= NOW() - INTERVAL '${ANIMATION_EMAIL_RESEND_DAYS} days'
)`

const AUDIENCE_FROM = `
  FROM users u
  LEFT JOIN LATERAL (
    SELECT profile.gender, profile.status FROM user_profiles profile
    WHERE profile.user_id = u.id
    LIMIT 1
  ) up ON TRUE
  LEFT JOIN LATERAL (
    SELECT p.url FROM photos p
    WHERE p.user_id = u.id AND p.is_primary IS TRUE
    ORDER BY p.created_at DESC, p.id
    LIMIT 1
  ) primary_photo ON TRUE
  LEFT JOIN email_preferences ep ON ep.user_id = u.id
  LEFT JOIN LATERAL (
    SELECT 1 AS hit FROM email_suppression_list s
    WHERE LOWER(s.email) = LOWER(u.email)
    LIMIT 1
  ) es ON TRUE`

function audienceWhere (audience: AnimationAudience) {
  return `WHERE ${ACTIVE_MEMBER_SQL}
    AND ${AUDIENCE_CONDITIONS[audience]}`
}

/* ------------------------------------------------------------------------ */
/* Types                                                                     */
/* ------------------------------------------------------------------------ */

export type AnimationPreviewInput = {
  audience: AnimationAudience
  templateId: string
}

export type AnimationPreview = {
  audience: AnimationAudience
  templateId: string
  /** Members who receive the internal message. */
  internalCount: number
  /** E-mail is allowed for this template (the consent request is internal only). */
  emailAllowedForTemplate: boolean
  smtpAvailable: boolean
  email: {
    /** Members who consented and were not e-mailed this template recently. */
    eligible: number
    /** What one send will actually e-mail (eligible, capped). */
    willSend: number
    /** Members of the audience who will not get an e-mail. */
    excluded: number
    /** Why, as counts. Keys are listed in EMAIL_EXCLUSION_LABELS. */
    reasons: Record<string, number>
  }
}

export type AnimationSendInput = {
  flyer?: import('@/lib/validation').MessageAttachmentInput
  audience: AnimationAudience
  templateId: string
  title: string
  body: string
  channels: AnimationChannel[]
}

export type AnimationSendResult =
  | { status: 'invalid'; message: string }
  | { status: 'smtp_unavailable' }
  | { status: 'error'; message: string }
  | {
      status: 'done'
      internal: { requested: boolean; sent: number; failed: boolean }
      email: { requested: boolean; sent: number; failed: number; skipped: number; campaignId: string | null }
      historyRecorded: boolean
    }

export type AnimationHistoryEntry = {
  id: string
  createdAt: string
  templateId: string
  title: string
  audience: string
  channels: string[]
  internalSentCount: number
  emailSentCount: number
  emailFailedCount: number
  emailSkippedCount: number
}

export type AnimationHistory =
  | { available: true; entries: AnimationHistoryEntry[] }
  | { available: false; entries: [] }

/* ------------------------------------------------------------------------ */
/* Helpers                                                                   */
/* ------------------------------------------------------------------------ */

function smtpReady () {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_PORT && process.env.SMTP_USER && process.env.SMTP_PASS)
}

function appUrl (path: string) {
  const base = process.env.NEXT_PUBLIC_BASE_URL || process.env.NEXTAUTH_URL || 'https://rencontrelovehotel.com'
  return `${base.replace(/\/$/, '')}${path.startsWith('/') ? path : `/${path}`}`
}

/**
 * Where a member stops news e-mails: a signed link that works without signing
 * in. Not /unsubscribe, which deletes the account.
 */
function unsubscribeUrl (memberId: string) {
  return newsUnsubscribeUrl(memberId, appUrl('/'))
}

function escapeHtml (value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

async function buildAnimationEmail (title: string, body: string, memberId: string, templateId: string) {
  const siteUrl = appUrl('/')
  const optOut = unsubscribeUrl(memberId)
  const footer = 'Vous recevez cet e-mail car vous avez accepté de recevoir les actualités de Joug Rencontre.'
  const text = `${body}\n\nOuvrir Joug Rencontre : ${siteUrl}\n\n--\n${footer}\nPour ne plus les recevoir : ${optOut}`
  const paragraphs = body
    .split(/\n{2,}/)
    .map(part => `<p style="margin:0 0 16px">${escapeHtml(part).replace(/\n/g, '<br>')}</p>`)
    .join('')
  const html = templateId === 'renewal' ? renewalEmailHtml(paragraphs, escapeHtml(siteUrl), escapeHtml(optOut)) : `<!doctype html><html lang="fr"><body style="margin:0;padding:24px;background:#f6f3ec;font-family:Georgia,serif;color:#1c1d20">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e6dcc6;border-radius:16px;padding:28px">
<h1 style="margin:0 0 20px;font-size:22px;color:#1c1d20">${escapeHtml(title)}</h1>
${paragraphs}
<p style="margin:24px 0"><a href="${escapeHtml(siteUrl)}" style="display:inline-block;padding:12px 20px;border-radius:10px;background:#20232a;color:#efe3c7;text-decoration:none">Ouvrir Joug Rencontre</a></p>
<p style="margin:24px 0 0;font-size:12px;color:#6b6b6b">${escapeHtml(footer)} <a href="${escapeHtml(optOut)}" style="color:#6b5a35">Se désinscrire des actualités</a></p>
</div></body></html>`
  return { subject: title, text, html, unsubscribeUrl: optOut }
}

type CountRow = {
  internal_count: number | string
  suppressed: number | string
  email_unverified: number | string
  opted_out: number | string
  missing_campaign_opt_in: number | string
  already_sent: number | string
  email_eligible: number | string
}

const toNumber = (value: unknown) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/** Counts only: no member id, name or address leaves this query. */
async function countAudience (adminId: string, audience: AnimationAudience, templateId: string) {
  const rows = await sql.query<CountRow[]>(
    `
      SELECT
        COUNT(*)::int AS internal_count,
        COUNT(*) FILTER (WHERE es.hit IS NOT NULL)::int AS suppressed,
        COUNT(*) FILTER (WHERE es.hit IS NULL
          AND (NULLIF(TRIM(u.email), '') IS NULL OR u.email_verified IS NOT TRUE))::int AS email_unverified,
        COUNT(*) FILTER (WHERE es.hit IS NULL
          AND NULLIF(TRIM(u.email), '') IS NOT NULL AND u.email_verified IS TRUE
          AND ep.opted_out_at IS NOT NULL)::int AS opted_out,
        COUNT(*) FILTER (WHERE es.hit IS NULL
          AND NULLIF(TRIM(u.email), '') IS NOT NULL AND u.email_verified IS TRUE
          AND ep.opted_out_at IS NULL AND ep.campaign_opt_in IS NOT TRUE)::int AS missing_campaign_opt_in,
        COUNT(*) FILTER (WHERE ${EMAIL_CONSENT_SQL} AND ${ALREADY_SENT_SQL})::int AS already_sent,
        COUNT(*) FILTER (WHERE ${EMAIL_CONSENT_SQL} AND NOT ${ALREADY_SENT_SQL})::int AS email_eligible
      ${AUDIENCE_FROM}
      ${audienceWhere(audience)}
    `,
    [adminId, templateId]
  )
  const row = rows[0]
  const eligible = toNumber(row?.email_eligible)
  const willSend = Math.min(eligible, ANIMATION_EMAIL_CAP)
  const reasons: Record<string, number> = {}
  const add = (key: string, value: number) => { if (value > 0) reasons[key] = value }
  add('missing_campaign_opt_in', toNumber(row?.missing_campaign_opt_in))
  add('opted_out', toNumber(row?.opted_out))
  add('suppressed', toNumber(row?.suppressed))
  add('email_unverified', toNumber(row?.email_unverified))
  add('already_sent', toNumber(row?.already_sent))
  add('over_cap', eligible - willSend)
  const internalCount = toNumber(row?.internal_count)
  return { internalCount, eligible, willSend, excluded: internalCount - willSend, reasons }
}

type Selection =
  | { ok: false; error: string }
  | { ok: true; audience: AnimationAudience; template: NonNullable<ReturnType<typeof findAnimationTemplate>> }

function validateSelection (audience: unknown, templateId: unknown): Selection {
  if (!isAnimationAudience(audience)) return { ok: false, error: 'Public inconnu.' }
  const template = findAnimationTemplate(templateId)
  if (!template) return { ok: false, error: 'Modèle inconnu.' }
  return { ok: true, audience, template }
}

async function runWithConcurrency<T> (items: T[], limit: number, task: (item: T) => Promise<void>) {
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++]
      await task(item)
    }
  })
  await Promise.all(workers)
}

/* ------------------------------------------------------------------------ */
/* Server actions                                                            */
/* ------------------------------------------------------------------------ */

export async function previewAnimationAudience (input: AnimationPreviewInput): Promise<AnimationPreview> {
  const admin = await requireAdmin()
  const selection = validateSelection(input?.audience, input?.templateId)
  if (!selection.ok) throw new Error(selection.error)

  const counts = await countAudience(admin.id, selection.audience, selection.template.id)
  return {
    audience: selection.audience,
    templateId: selection.template.id,
    internalCount: counts.internalCount,
    emailAllowedForTemplate: selection.template.channels.includes('email'),
    smtpAvailable: smtpReady(),
    email: {
      eligible: counts.eligible,
      willSend: counts.willSend,
      excluded: counts.excluded,
      reasons: counts.reasons
    }
  }
}

type EmailRecipientRow = {
  id: string
  email: string
  email_verified: boolean | null
  status: string | null
  is_banned: boolean | null
  campaign_opt_in: boolean | null
  opted_out_at: string | Date | null
  suppressed: boolean | null
}

/**
 * Sends the message on the chosen channels. Internal messages reuse the
 * existing broadcast delivery. E-mail goes only to consenting members, at most
 * ANIMATION_EMAIL_CAP per send, three at a time, and every attempt is logged.
 * Once delivery has started this never throws: it reports what happened.
 */
export async function sendAnimationMessage (input: AnimationSendInput): Promise<AnimationSendResult> {
  const admin = await requireAdmin()
  const selection = validateSelection(input?.audience, input?.templateId)
  if (!selection.ok) return { status: 'invalid', message: selection.error }
  const { audience, template } = selection

  const channels = Array.from(new Set(Array.isArray(input.channels) ? input.channels : []))
  if (channels.length === 0 || channels.some(channel => channel !== 'internal' && channel !== 'email')) {
    return { status: 'invalid', message: 'Choisissez au moins un canal.' }
  }
  const wantsInternal = channels.includes('internal')
  const wantsEmail = channels.includes('email')
  if (wantsEmail && !template.channels.includes('email')) {
    return { status: 'invalid', message: 'Ce modèle s’envoie uniquement en message interne.' }
  }

  const title = String(input.title || '').trim().slice(0, 180)
  const body = String(input.body || '').trim().slice(0, 2000)
  if (title.length < 3) return { status: 'invalid', message: 'Le titre est trop court.' }
  if (body.length < 8) return { status: 'invalid', message: 'Le message est trop court.' }

  if (wantsEmail && !smtpReady()) return { status: 'smtp_unavailable' }

  // Everything that can fail before delivery happens first, so a failure here
  // sends nothing at all.
  let emailRecipients: EmailRecipientRow[] = []
  let emailSkipped = 0
  let campaignId: string | null = null
  let memberIds: string[] = []
  try {
    if (wantsEmail) {
      const counts = await countAudience(admin.id, audience, template.id)
      emailRecipients = await sql.query<EmailRecipientRow[]>(
        `
          SELECT u.id, u.email, u.email_verified, u.status, u.is_banned,
                 ep.campaign_opt_in, ep.opted_out_at, (es.hit IS NOT NULL) AS suppressed
          ${AUDIENCE_FROM}
          ${audienceWhere(audience)}
            AND ${EMAIL_CONSENT_SQL}
            AND NOT ${ALREADY_SENT_SQL}
          ORDER BY u.created_at ASC, u.id
          LIMIT ${ANIMATION_EMAIL_CAP}
        `,
        [admin.id, template.id]
      )
      // Second check against the shared policy, so the SQL can never be looser.
      emailRecipients = emailRecipients.filter(row =>
        row.email_verified === true &&
        canSendEmailForPurpose({
          purpose: 'campaign',
          requestedByUser: false,
          user: { status: row.status, isBanned: row.is_banned },
          preference: { campaignOptIn: row.campaign_opt_in, optedOutAt: row.opted_out_at },
          suppressed: Boolean(row.suppressed)
        }).allowed
      ).slice(0, ANIMATION_EMAIL_CAP)
      emailSkipped = Math.max(0, counts.internalCount - emailRecipients.length)

      const [campaign] = await sql.query<{ id: string }[]>(
        `
          INSERT INTO email_campaigns (
            name, audience_filter, status, created_by, eligible_count, skipped_count
          )
          VALUES ($1, $2::jsonb, 'sending', $3, $4, $5)
          RETURNING id
        `,
        [
          `Animation · ${template.label} · ${title}`.slice(0, 240),
          JSON.stringify({ source: 'animation', audience, templateId: template.id }),
          admin.id,
          emailRecipients.length,
          emailSkipped
        ]
      )
      campaignId = campaign?.id ?? null
    }

    if (wantsInternal && audience !== 'all') {
      const rows = await sql.query<{ id: string }[]>(
        `SELECT u.id ${AUDIENCE_FROM} ${audienceWhere(audience)} ORDER BY u.created_at ASC, u.id`,
        [admin.id]
      )
      memberIds = rows.map(row => String(row.id))
    }
  } catch (error) {
    console.error('Animation : préparation de l’envoi impossible', error)
    return { status: 'error', message: 'La préparation de l’envoi a échoué. Rien n’a été envoyé.' }
  }

  // Internal channel: the existing delivery functions, unchanged.
  let internalSent = 0
  let internalFailed = false
  if (wantsInternal) {
    const message = { title, description: body,  ...(input.flyer ? { flyer: input.flyer } : template.id === 'renewal' ? { renewalFlyer: true } : {}), priority: 'normal' as const }
    if (audience === 'all') {
      try {
        const result = await sendInternalMessageToAllUsers(message)
        internalSent += result.sentCount
      } catch (error) {
        console.error('Animation : message interne interrompu', error)
        internalFailed = true
      }
    } else {
      for (let start = 0; start < memberIds.length; start += 500) {
        try {
          const result = await sendInternalMessageToMembers({ ...message, userIds: memberIds.slice(start, start + 500) })
          internalSent += result.sentCount
        } catch (error) {
          console.error('Animation : message interne interrompu', error)
          internalFailed = true
        }
      }
    }
  }

  // E-mail channel.
  let emailSent = 0
  let emailFailed = 0
  if (wantsEmail && emailRecipients.length > 0) {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT),
      secure: process.env.SMTP_SECURE === 'true',
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 10_000
    })
    const metadata = JSON.stringify({ source: 'animation', templateId: template.id, audience })

    await runWithConcurrency(emailRecipients, 3, async recipient => {
      let status: 'sent' | 'error' = 'error'
      let providerId: string | null = null
      let errorMessage: string | null = null
      try {
        const content = await buildAnimationEmail(title, body, recipient.id, template.id)
        const info = await transporter.sendMail({
          from: process.env.SMTP_FROM || 'no-reply@rencontrelovehotel.com',
          to: recipient.email,
          subject: content.subject,
          text: content.text,
          html: content.html,
          headers: { 'List-Unsubscribe': `<${content.unsubscribeUrl}>` }
        })
        status = 'sent'
        providerId = info?.messageId ? String(info.messageId) : null
        emailSent += 1
      } catch (error) {
        emailFailed += 1
        errorMessage = (error instanceof Error ? error.message : 'Échec SMTP').slice(0, 300)
      }
      try {
        await sql.query(
          `
            INSERT INTO email_send_logs (
              campaign_id, user_id, email, purpose, status, provider_message_id, error_message, metadata
            )
            VALUES ($1, $2, $3, 'campaign', $4, $5, $6, $7::jsonb)
          `,
          [campaignId, recipient.id, recipient.email, status, providerId, errorMessage, metadata]
        )
      } catch (error) {
        console.warn('Animation : journal d’envoi non enregistré', error)
      }
    })
  }

  if (campaignId) {
    try {
      await sql.query(
        `
          UPDATE email_campaigns
          SET status = $2, sent_count = $3, error_count = $4,
              sent_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
          WHERE id = $1
        `,
        [campaignId, emailSent > 0 || emailFailed === 0 ? 'sent' : 'failed', emailSent, emailFailed]
      )
    } catch (error) {
      console.warn('Animation : campagne non mise à jour', error)
    }
  }

  let historyRecorded = false
  try {
    await sql.query(
      `
        INSERT INTO member_broadcasts (
          created_by, audience, template_id, title, channels,
          internal_sent_count, internal_failed, email_campaign_id,
          email_sent_count, email_failed_count, email_skipped_count
        )
        VALUES ($1, $2, $3, $4, $5::text[], $6, $7, $8, $9, $10, $11)
      `,
      [admin.id, audience, template.id, title, channels, internalSent, internalFailed, campaignId, emailSent, emailFailed, emailSkipped]
    )
    historyRecorded = true
  } catch (error) {
    console.warn('Animation : historique non enregistré', error)
  }

  return {
    status: 'done',
    internal: { requested: wantsInternal, sent: internalSent, failed: internalFailed },
    email: { requested: wantsEmail, sent: emailSent, failed: emailFailed, skipped: wantsEmail ? emailSkipped : 0, campaignId },
    historyRecorded
  }
}

export async function listAnimationHistory (): Promise<AnimationHistory> {
  await requireAdmin()
  try {
    const rows = await sql.query<Record<string, unknown>[]>(
      `
        SELECT id, created_at, template_id, title, audience, channels,
               internal_sent_count, email_sent_count, email_failed_count, email_skipped_count
        FROM member_broadcasts
        ORDER BY created_at DESC
        LIMIT 30
      `
    )
    return {
      available: true,
      entries: rows.map(row => ({
        id: String(row.id),
        createdAt: new Date(row.created_at as string).toISOString(),
        templateId: String(row.template_id),
        title: String(row.title),
        audience: String(row.audience),
        channels: Array.isArray(row.channels) ? row.channels.map(String) : [],
        internalSentCount: toNumber(row.internal_sent_count),
        emailSentCount: toNumber(row.email_sent_count),
        emailFailedCount: toNumber(row.email_failed_count),
        emailSkippedCount: toNumber(row.email_skipped_count)
      }))
    }
  } catch (error) {
    console.warn('Animation : historique indisponible', error)
    return { available: false, entries: [] }
  }
}
