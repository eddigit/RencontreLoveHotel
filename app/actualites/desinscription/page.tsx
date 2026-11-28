import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { sql } from '@/lib/db'
import { verifyNewsUnsubscribeToken } from '@/lib/news-unsubscribe'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Ne plus recevoir les actualités · Joug Rencontre',
  robots: { index: false, follow: false }
}

type SearchParams = Record<string, string | string[] | undefined>

/** Records the refusal only on the button press, so a mail scanner opening the link changes nothing. */
async function confirmUnsubscribe (formData: FormData) {
  'use server'
  const token = String(formData.get('t') || '')
  const memberId = verifyNewsUnsubscribeToken(token)
  if (!memberId) redirect('/actualites/desinscription')
  await sql.query(`
    INSERT INTO email_preferences (user_id, campaign_opt_in, campaign_opt_in_at, opted_out_at, source, updated_at)
    VALUES ($1, FALSE, NULL, CURRENT_TIMESTAMP, 'email_link', CURRENT_TIMESTAMP)
    ON CONFLICT (user_id) DO UPDATE
      SET campaign_opt_in = FALSE, campaign_opt_in_at = NULL, opted_out_at = CURRENT_TIMESTAMP,
          source = 'email_link', updated_at = CURRENT_TIMESTAMP
  `, [memberId])
  redirect(`/actualites/desinscription?t=${encodeURIComponent(token)}&fait=1`)
}

// Public link at the end of every news e-mail: the signed token identifies the member, no sign-in needed.
// It stops news e-mails only; the account and service e-mails are untouched.
export default async function NewsUnsubscribePage ({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams
  const token = typeof params.t === 'string' ? params.t : ''
  const valid = Boolean(verifyNewsUnsubscribeToken(token))
  const done = valid && params.fait === '1'

  return (
    <div className='container mx-auto max-w-xl px-4 py-16 text-center'>
      <h1 className='mb-6 text-3xl font-bold'>
        {done ? 'C’est noté' : valid ? 'Ne plus recevoir les actualités' : 'Lien invalide'}
      </h1>
      {done ? (
        <p role='status' className='mb-8 text-lg leading-8'>
          Vous ne recevrez plus les actualités de Joug Rencontre par e-mail. Votre compte n’est pas modifié,
          et vous pouvez les réactiver à tout moment depuis votre profil.
        </p>
      ) : valid ? (
        <form action={confirmUnsubscribe} className='mb-8 space-y-6'>
          <input type='hidden' name='t' value={token} />
          <p className='text-lg leading-8'>
            Confirmez pour ne plus recevoir les actualités de Joug Rencontre par e-mail. Votre compte reste actif.
          </p>
          <button type='submit' className='inline-flex min-h-12 items-center justify-center rounded-xl bg-[#d6bc87] px-6 text-base font-black text-black'>
            Ne plus recevoir les actualités
          </button>
        </form>
      ) : (
        <p role='alert' className='mb-8 text-lg leading-8'>
          Ce lien est incomplet ou n’est plus valable. Vous pouvez régler vos e-mails depuis votre profil,
          onglet « E-mails ».
        </p>
      )}
      <Link href='/' className='inline-flex min-h-11 items-center underline'>Retour à l’accueil</Link>
    </div>
  )
}
