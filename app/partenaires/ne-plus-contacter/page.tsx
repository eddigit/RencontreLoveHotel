import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { sql } from '@/lib/db'
import { verifyOptOutToken } from '@/lib/partner-mailer'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Ne plus être contacté · Joug Rencontre',
  robots: { index: false, follow: false }
}

type SearchParams = Record<string, string | string[] | undefined>

/** Records the refusal only on the button press, so a mail scanner opening the link changes nothing. */
async function confirmOptOut (formData: FormData) {
  'use server'
  const token = String(formData.get('t') || '')
  const email = verifyOptOutToken(token)
  if (!email) redirect('/partenaires/ne-plus-contacter')
  await sql.query('INSERT INTO partner_email_optouts (email) VALUES ($1) ON CONFLICT (email) DO NOTHING', [email])
  // A known partner with this address is marked « opposition au contact » on its file too.
  await sql.query(`
    UPDATE partners SET contact_opposed = TRUE, updated_at = CURRENT_TIMESTAMP
    WHERE lower(email) = $1 AND contact_opposed = FALSE
  `, [email])
  redirect(`/partenaires/ne-plus-contacter?t=${encodeURIComponent(token)}&fait=1`)
}

// Public link at the end of every partner prospecting email: no login needed,
// the signed token alone identifies the address to stop contacting.
export default async function PartnerOptOutPage ({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams
  const token = typeof params.t === 'string' ? params.t : ''
  const valid = Boolean(verifyOptOutToken(token))
  const done = valid && params.fait === '1'

  return (
    <div className='container mx-auto max-w-xl px-4 py-16 text-center'>
      <h1 className='mb-6 text-3xl font-bold'>
        {done ? 'Demande enregistrée' : valid ? 'Ne plus être contacté' : 'Lien invalide'}
      </h1>
      {done ? (
        <p role='status' className='mb-8 text-lg leading-8'>
          Votre adresse ne recevra plus de messages de prospection de la part de Joug Rencontre.
          Nous vous remercions de votre attention.
        </p>
      ) : valid ? (
        <form action={confirmOptOut} className='mb-8 space-y-6'>
          <input type='hidden' name='t' value={token} />
          <p className='text-lg leading-8'>Confirmez pour ne plus recevoir de message de prospection de Joug Rencontre.</p>
          <button type='submit' className='inline-flex min-h-12 items-center justify-center rounded-xl bg-[#d6bc87] px-6 text-base font-black text-black'>
            Ne plus me contacter
          </button>
        </form>
      ) : (
        <p role='alert' className='mb-8 text-lg leading-8'>
          Ce lien est incomplet ou n’est plus valable. Vous pouvez aussi nous écrire à
          {' '}<a className='underline' href='mailto:jougworld@gmail.com'>jougworld@gmail.com</a>{' '}
          pour ne plus être contacté.
        </p>
      )}
      <Link href='/' className='inline-flex min-h-11 items-center underline'>Retour à l’accueil</Link>
    </div>
  )
}
