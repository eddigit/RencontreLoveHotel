import { CommunicationCoverage } from '@/components/admin-animation/communication-coverage'
import { getCommunicationCoverage } from '@/lib/communication-coverage'
import Link from 'next/link'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { Megaphone } from 'lucide-react'
import { authOptions } from '@/lib/auth'
import { AdminHeader } from '@/components/admin-header'
import { AdminTabs } from '@/components/admin-tabs'
import MainLayout from '@/components/layout/main-layout'
import { listAnimationHistory } from '@/actions/animation-actions'
import { AnimationComposer } from '@/components/admin-animation/animation-composer'
import { AnimationHistoryList } from '@/components/admin-animation/animation-history'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Animation · Administration', robots: { index: false, follow: false } }

export default async function AdminAnimationPage () {
  const session = await getServerSession(authOptions)
  if (session?.user?.role !== 'admin') redirect('/unauthorized')
  const [history, coverage] = await Promise.all([
    listAnimationHistory().catch(() => null),
    getCommunicationCoverage().catch(() => null)
  ])

  return (
    <MainLayout>
      <div className='container py-8 text-white'>
        <AdminHeader user={session.user} />
        <AdminTabs />
        <section aria-labelledby='animation-heading' className='mx-auto max-w-5xl space-y-6'>
          <header className='flex items-center gap-4'>
            <Megaphone aria-hidden='true' className='h-9 w-9 shrink-0 text-[#d6bc87]' />
            <div>
              <h2 id='animation-heading' className='text-3xl font-bold tracking-tight sm:text-4xl'>Animation</h2>
              <p className='mt-1 text-sm text-white/70'>
                Préparez une relance sans e-mail ou personnalisez une campagne classique.
              </p>
            </div>
          </header>
          {coverage ? <CommunicationCoverage coverage={coverage} /> : (
            <p role='status' className='text-sm text-amber-200'>Suivi des autorisations indisponible. Réessayez plus tard.</p>
          )}
          <Link href='/admin/animation/relance' className='block rounded-2xl border border-[#d6bc87]/40 bg-white/[.04] p-5 hover:border-[#d6bc87]'>
            <h3 className='text-lg font-bold text-[#d6bc87]'>Relance des membres · Et si on se retrouvait sur Joug ? →</h3>
            <p className='mt-1 text-sm'>Message privé, flyer et alerte dans Joug. Notification discrète sur les appareils abonnés. Aucun e-mail.</p>
          </Link>
          <h3 className='text-xl font-bold'>Campagne classique</h3>
          <AnimationComposer />
          <AnimationHistoryList history={history} />
        </section>
      </div>
    </MainLayout>
  )
}
