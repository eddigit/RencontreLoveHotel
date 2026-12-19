import { AdminHeader } from '@/components/admin-header'
import { AdminTabs } from '@/components/admin-tabs'
import MainLayout from '@/components/layout/main-layout'
import { previewMemberRelaunch } from '@/actions/member-relaunch'
import { MemberRelaunch } from './member-relaunch'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Relance des membres · Joug', robots: { index: false, follow: false } }

export default async function RelaunchPage () {
  const preview = await previewMemberRelaunch()
  return (
    <MainLayout>
      <div className='container mx-auto px-4 py-8 text-white'>
        <AdminHeader user={{ name: preview.sender }} />
        <AdminTabs />
        <MemberRelaunch preview={preview} />
      </div>
    </MainLayout>
  )
}
