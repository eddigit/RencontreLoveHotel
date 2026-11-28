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
  const history = await listAnimationHistory().catch(() => null)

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
                Écrire aux membres en un clic, par message interne et, pour ceux qui l’ont accepté, par e-mail.
              </p>
            </div>
          </header>
          <AnimationComposer />
          <AnimationHistoryList history={history} />
        </section>
      </div>
    </MainLayout>
  )
}
