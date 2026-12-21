import { getTeamPulse, teamHistory } from '@/actions/team-stream'
import { getTeamProposals } from '@/actions/team-partners'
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

export default async function TeamPage({ searchParams }: {searchParams: Promise<{vue?: string}>}) {
  const { vue } = await searchParams
  const pulse = await getTeamPulse()
  const [board, entries, proposals] = await Promise.all([getTeamBoard(), teamHistory(), getTeamProposals()])
  return (
    <MainLayout>
      <div className='mx-auto max-w-7xl px-4 py-6 sm:px-8'>
        <AdminHeader moderation={!board.isAdmin} user={board.members.find(person => person.id === board.viewerId)} />
        <AdminTabs moderation={!board.isAdmin} />
        <TeamWorkspace key={vue || 'main'} board={board} pulse={pulse} latest={entries} proposals={proposals} view={vue || 'discussion'} />
        {board.isAdmin && <Invitations accounts={await pendingInvitations()} />}
      </div>
    </MainLayout>
  )
}
