import { pendingInvitations } from '@/actions/moderator-invitations'
import { Invitations } from './invitations'
import type { Metadata } from 'next'
import { getTeamBoard } from '@/actions/team-actions'
import { AdminHeader } from '@/components/admin-header'
import { AdminTabs } from '@/components/admin-tabs'
import MainLayout from '@/components/layout/main-layout'
import { TeamWorkspace } from './team-workspace'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Équipe · Joug', robots: { index: false, follow: false } }

export default async function TeamPage() {
  const board = await getTeamBoard()
  return (
    <MainLayout>
      <div className='mx-auto max-w-7xl px-4 py-6 sm:px-8'>
        <AdminHeader moderation={!board.isAdmin} user={board.members.find(person => person.id === board.viewerId)} />
        <AdminTabs moderation={!board.isAdmin} />
        {board.isAdmin && <Invitations accounts={await pendingInvitations()} />}
        <TeamWorkspace board={board} />
      </div>
    </MainLayout>
  )
}
