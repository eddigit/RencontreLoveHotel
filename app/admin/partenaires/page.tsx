import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { AdminHeader } from '@/components/admin-header'
import { AdminTabs } from '@/components/admin-tabs'
import MainLayout from '@/components/layout/main-layout'
import { PartnersManager } from '@/components/admin-partners/partners-manager'

export const dynamic = 'force-dynamic'
// Sending to a selection of up to 50 partners goes through Gmail one by one.
export const maxDuration = 60
export const metadata: Metadata = { title: 'Partenaires · Administration', robots: { index: false, follow: false } }

export default async function AdminPartnersPage () {
  const session = await getServerSession(authOptions)
  if (session?.user?.role !== 'admin') redirect('/unauthorized')
  return (
    <MainLayout>
      <div className='container py-8 text-white'>
        <AdminHeader user={session.user} />
        <AdminTabs />
        <section aria-labelledby='partners-heading'>
          <PartnersManager />
        </section>
      </div>
    </MainLayout>
  )
}
