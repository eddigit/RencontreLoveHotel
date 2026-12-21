import { createHash, randomBytes } from 'node:crypto'
import { hash } from 'bcryptjs'
import { z } from 'zod'
import { sql } from '@/lib/db'
import { LEGAL_POLICY_VERSIONS as versions, isCurrentRegistrationConsent } from '@/lib/legal-policy'
import { userRegistrationSchema } from '@/lib/validation'

// Only pre-provisioned accounts qualify. A link can never grant a role.
export const pendingModerator = `role = 'community_moderator' AND status = 'pending_activation'
  AND email_verified IS FALSE AND password_hash IS NULL AND NOT coalesce(is_banned, false)`

const inputSchema = z.object({
  token: z.string().max(110),
  name: z.string().trim().pipe(userRegistrationSchema.shape.name),
  password: userRegistrationSchema.shape.password.refine(value => Buffer.byteLength(value) <= 72),
  consent: z.object({
    adult: z.literal(true), terms: z.literal(true), antiSolicitation: z.literal(true),
    versions: z.object({ terms: z.string(), privacy: z.string(), antiSolicitation: z.string() })
  }).refine(isCurrentRegistrationConsent)
}).strict()

const duration = 24 * 60 * 60 * 1000
function digest(token: string, address: string) {
  return createHash('sha256').update('moderator-activation-v1\0').update(token).update('\0').update(address).digest('hex')
}

export function newActivation(id: string, email: string) {
  const token = [id, Date.now() + duration, randomBytes(32).toString('base64url')].join('.')
  return { token, fingerprint: digest(token, email) }
}

export async function activateModerator(input: unknown) {
  const parsed = inputSchema.safeParse(input)
  if (!parsed.success) return false
  const { token, name, password } = parsed.data
  const [id, expiry, nonce, extra] = token.split('.')
  if (extra !== undefined || !z.string().uuid().safeParse(id).success ||
      !/^\d{13}$/.test(expiry) || Number(expiry) <= Date.now() || !/^[\w-]{43}$/.test(nonce || '')) return false

  const [target] = await sql.query<{ email: string; fingerprint: string }[]>(
    `SELECT email, email_verification_token AS fingerprint FROM users WHERE id = $1 AND ${pendingModerator}`, [id])
  if (!target || target.fingerprint !== digest(token, target.email)) return false
  const passwordHash = await hash(password, 12)

  // Recheck after bcrypt. Consuming the link and recording all three choices are one statement.
  const [result] = await sql.query<{ complete: boolean }[]>(`
    WITH activated AS (
      UPDATE users SET status = 'active', email_verified = true, name = $4, password_hash = $5,
        email_verification_token = NULL, password_reset_token = NULL, password_reset_token_expires_at = NULL,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $1 AND email = $2 AND email_verification_token = $3 AND ${pendingModerator}
        AND to_timestamp($6::double precision / 1000) > clock_timestamp()
      RETURNING id
    ), accepted AS (
      INSERT INTO legal_acceptances (user_id, document_type, document_version, adult_confirmed, metadata)
      SELECT id, doc.kind, doc.version, true, '{"source":"moderator_activation"}'::jsonb
      FROM activated CROSS JOIN (VALUES ('terms', $7::text), ('privacy', $8::text),
        ('anti_solicitation', $9::text)) AS doc(kind, version)
      RETURNING user_id
    ) SELECT count(*) = 3 AS complete FROM accepted`,
  [id, target.email, target.fingerprint, name, passwordHash, expiry, versions.terms, versions.privacy, versions.antiSolicitation])
  return result?.complete === true
}
