import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth/next'
import { Sparkles } from 'lucide-react'
import { authOptions } from '@/lib/auth'
import { listShowcasePartners } from '@/lib/partner-showcase'
import { PartnerCard } from '@/components/partner-showcase/partner-cards'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Nos partenaires · Joug Rencontre',
  robots: { index: false, follow: false }
}

// Members only: the middleware protects /partenaires, and the data layer
// checks the session again (requireCurrentUser).
export default async function PartnersPage () {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) redirect('/login')

  const { featured, others } = await listShowcasePartners()
  const empty = featured.length === 0 && others.length === 0

  return (
    <main className='mx-auto w-full max-w-6xl px-4 py-8 text-[#f1eee8] sm:py-10'>
      <header className='max-w-2xl space-y-3'>
        <p className='text-xs font-semibold uppercase tracking-[0.18em] text-[#d6bc87]'>Réservé aux membres</p>
        <h1 className='text-3xl font-bold text-white sm:text-4xl'>Nos partenaires</h1>
        <p className='text-base leading-7 text-white/70'>
          Des adresses choisies pour vos rencontres, avec des avantages réservés aux membres Joug.
        </p>
      </header>

      {empty && (
        <section className='mt-8 rounded-2xl border border-white/10 bg-[#141519] p-6 sm:p-8' aria-labelledby='partners-empty'>
          <h2 id='partners-empty' className='text-lg font-semibold text-white'>Les premières adresses arrivent bientôt</h2>
          <p className='mt-2 max-w-xl text-sm leading-6 text-white/70'>
            Nous finalisons les fiches de nos premiers lieux partenaires. Elles apparaîtront ici dès leur publication.
          </p>
        </section>
      )}

      {featured.length > 0 && (
        <section className='mt-8 rounded-2xl border border-[#d6bc87]/25 bg-[#141519] p-4 sm:p-6' aria-labelledby='partners-featured'>
          <h2 id='partners-featured' className='flex items-center gap-2 text-xl font-semibold text-white'>
            <Sparkles className='h-5 w-5 text-[#d6bc87]' aria-hidden='true' />À la une
          </h2>
          <ul className='mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3'>
            {featured.map(card => <li key={card.slug}><PartnerCard card={card} prominent /></li>)}
          </ul>
        </section>
      )}

      {others.length > 0 && (
        <section className='mt-10' aria-labelledby='partners-all'>
          <h2 id='partners-all' className='text-xl font-semibold text-white'>
            {featured.length > 0 ? 'Tous nos partenaires' : 'Nos lieux partenaires'}
          </h2>
          <ul className='mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3'>
            {others.map(card => <li key={card.slug}><PartnerCard card={card} /></li>)}
          </ul>
        </section>
      )}
    </main>
  )
}
