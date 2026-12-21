'use server'

import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { compare } from 'bcryptjs'
import type { PoolClient } from 'pg'
import { z } from 'zod'
import { sql, withTransaction } from '@/lib/db'
import { requireCurrentUser } from '@/lib/server-auth'
import { rateLimit } from '@/lib/rate-limit'
import { sendEmailChangeCode } from '@/lib/verification-email'

type Account = { id: string; email: string; password_hash: string }
type ChangeResult = { ok: true; email: string } | { ok: false; error: string }
const unavailable = 'Changement impossible pour le moment. Réessayez dans quelques instants.'
const invalidCode = 'Code incorrect ou expiré. Vérifiez le dernier code reçu ou demandez-en un nouveau.'
const addressUnavailable = 'Cette adresse ne peut pas être utilisée. Choisissez une autre adresse.'
const emailSchema = z.string().trim().toLowerCase().email().max(255)

// Les demandes et validations d’un même compte sont sérialisées, y compris
// lorsque plusieurs instances traitent les requêtes simultanément.
async function lockAccount(client: PoolClient, userId: string): Promise<Account | undefined> {
  const { rows } = await client.query<Account>(
    `SELECT id, email, password_hash FROM users WHERE id = $1 AND email_verified IS TRUE
       AND is_banned IS NOT TRUE AND COALESCE(status, 'active') = 'active' FOR UPDATE`, [userId])
  return rows[0]
}

function codeProof(account: Account, requestId: string, destination: string, code: string) {
  const secret = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET
  if (!secret) throw new Error('Vérification indisponible')
  return createHmac('sha256', secret)
    .update(JSON.stringify(['account-email', requestId, account.id, account.email, account.password_hash, destination, code]))
    .digest()
}

export async function requestEmailChange(address: string, password: string): Promise<ChangeResult> {
  const user = await requireCurrentUser()
  const parsed = emailSchema.safeParse(address)
  if (!parsed.success) return { ok: false, error: 'Saisissez une adresse e-mail valide.' }
  const email = parsed.data
  if (typeof password !== 'string' || !password || password.length > 256) {
    return { ok: false, error: 'Saisissez votre mot de passe Joug.' }
  }
  if (!rateLimit('change-email:' + user.id, 8, 15 * 60 * 1000).success) {
    return { ok: false, error: 'Trop de tentatives. Réessayez dans 15 minutes.' }
  }

  const id = randomUUID()
  const code = String(randomInt(1_000_000)).padStart(6, '0')
  try {
    const error = await withTransaction(async client => {
      const account = await lockAccount(client, user.id)
      if (!account) return unavailable
      if (account.email.trim().toLowerCase() === email) return 'C’est déjà votre adresse actuelle.'
      if (!account.password_hash) return 'Créez d’abord votre mot de passe Joug avec votre adresse actuelle.'
      if (!await compare(password, account.password_hash)) return 'Mot de passe Joug incorrect.'

      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['change-email:' + email])
      const limit = await client.query(
        `SELECT COUNT(*)::int AS count FROM email_send_logs
         WHERE purpose = 'verification' AND metadata->>'kind' = 'email_change'
           AND (user_id = $1 OR email = $2) AND created_at >= NOW() - INTERVAL '1 hour'`, [user.id, email])
      if (limit.rows[0].count >= 3) return 'Limite de trois envois par heure atteinte. Réessayez plus tard.'

      // Le code lui-même n’est jamais enregistré. Seule la dernière demande est valable.
      await client.query(
        `UPDATE email_send_logs SET metadata = (metadata - 'proof') || '{"phase":"replaced"}'::jsonb
         WHERE user_id = $1 AND purpose = 'verification' AND metadata->>'kind' = 'email_change'
           AND metadata->>'phase' IN ('reserved', 'pending')`, [user.id])
      await client.query(
        `INSERT INTO email_send_logs (id, user_id, email, purpose, status, metadata)
         VALUES ($1, $2, $3, 'verification', 'blocked', $4::jsonb)`,
        [id, user.id, email, JSON.stringify({
          kind: 'email_change', phase: 'reserved', attempts: 0,
          proof: codeProof(account, id, email, code).toString('hex')
        })])
      return null
    })
    if (error) return { ok: false, error }

    try {
      await sendEmailChangeCode(email, code)
    } catch {
      await sql`UPDATE email_send_logs SET status = 'error',
        metadata = (metadata - 'proof') || '{"phase":"failed"}'::jsonb WHERE id = ${id}`
      return { ok: false, error: 'Envoi impossible. Vérifiez la nouvelle adresse et réessayez.' }
    }
    const sent = await sql`UPDATE email_send_logs SET status = 'sent',
      metadata = metadata || '{"phase":"pending"}'::jsonb
      WHERE id = ${id} AND metadata->>'phase' = 'reserved' RETURNING id`
    return sent.length ? { ok: true, email } : { ok: false, error: invalidCode }
  } catch {
    return { ok: false, error: unavailable }
  }
}

export async function confirmEmailChange(address: string, code: string): Promise<ChangeResult> {
  const user = await requireCurrentUser()
  const parsed = emailSchema.safeParse(address)
  if (!parsed.success || typeof code !== 'string' || !/^\d{6}$/.test(code)) {
    return { ok: false, error: invalidCode }
  }
  const email = parsed.data
  try {
    return await withTransaction<ChangeResult>(async client => {
      const account = await lockAccount(client, user.id)
      if (!account) return { ok: false, error: unavailable }
      const { rows } = await client.query(
        `SELECT id, metadata FROM email_send_logs
         WHERE user_id = $1 AND email = $2 AND purpose = 'verification' AND status = 'sent'
           AND metadata->>'kind' = 'email_change' AND metadata->>'phase' = 'pending'
           AND created_at > NOW() - INTERVAL '15 minutes'
         ORDER BY created_at DESC LIMIT 1 FOR UPDATE`, [user.id, email])
      const request = rows[0]
      if (!request) return { ok: false, error: invalidCode }
      const proof = Buffer.from(request.metadata.proof, 'hex')
      if (!timingSafeEqual(proof, codeProof(account, request.id, email, code))) {
        const attempts = request.metadata.attempts + 1
        await client.query(
          `UPDATE email_send_logs SET metadata = CASE WHEN $2::int >= 5
             THEN (metadata - 'proof') || '{"phase":"locked"}'::jsonb
             ELSE metadata || jsonb_build_object('attempts', $2::int) END WHERE id = $1`,
          [request.id, attempts])
        return { ok: false, error: attempts >= 5 ? 'Trop de tentatives. Demandez un nouveau code.' : invalidCode }
      }

      // Ne révéler l’indisponibilité qu’après preuve de possession de l’adresse.
      const result = await client.query(
        `UPDATE users SET email = $2, email_verified = true, email_verification_token = NULL,
           password_reset_token = NULL, password_reset_token_expires_at = NULL, updated_at = NOW()
         WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = $2)
         RETURNING id`, [user.id, email])
      await client.query(
        `UPDATE email_send_logs SET metadata = (metadata - 'proof') || '{"phase":"used"}'::jsonb
         WHERE id = $1`, [request.id])
      return result.rowCount === 1 ? { ok: true, email } : { ok: false, error: addressUnavailable }
    })
  } catch (error) {
    return { ok: false, error: (error as { code?: string })?.code === '23505' ? addressUnavailable : unavailable }
  }
}

export async function cancelEmailChange(address: string): Promise<void> {
  const user = await requireCurrentUser()
  const email = emailSchema.parse(address)
  await sql`UPDATE email_send_logs SET metadata = (metadata - 'proof') || '{"phase":"cancelled"}'::jsonb
    WHERE user_id = ${user.id} AND email = ${email} AND purpose = 'verification'
      AND metadata->>'kind' = 'email_change' AND metadata->>'phase' = 'pending'`
}
