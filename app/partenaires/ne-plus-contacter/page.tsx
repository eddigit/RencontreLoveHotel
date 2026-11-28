import type { Metadata } from 'next'
import Link from 'next/link'
import { sql } from '@/lib/db'
import { verifyOptOutToken } from '@/lib/partner-mailer'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Ne plus être contacté · Joug Rencontre',
  robots: { index: false, follow: false }
}

type SearchParams = Record<string, string | string[] | undefined>

// Public link at the end of every partner prospecting email: no login needed,
// the signed token alone identifies the address to stop contacting.
export default async function PartnerOptOutPage ({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams
  const email = verifyOptOutToken(typeof params.t === 'string' ? params.t : '')
  let done = false
  if (email) {
    try {
      await sql.query('INSERT INTO partner_email_optouts (email) VALUES ($1) ON CONFLICT (email) DO NOTHING', [email])
      done = true
    } catch {
      done = false
    }
  }

  return (
    <div className='container mx-auto max-w-xl px-4 py-16 text-center'>
      <h1 className='mb-6 text-3xl font-bold'>
        {done ? 'Demande enregistrée' : 'Lien invalide'}
      </h1>
      {done ? (
        <p role='status' className='mb-8 text-lg leading-8'>
          Votre adresse ne recevra plus de messages de prospection de la part de Joug Rencontre.
          Nous vous remercions de votre attention.
        </p>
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
