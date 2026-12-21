'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Lightbulb, MessagesSquare, Store, UserPlus } from 'lucide-react'
import { getTeamPulse } from '@/actions/team-stream'
import { MemberReferralLink } from '@/components/member-referral-link'
import type { Pulse } from '@/lib/team'

export function useLiveTeam(initial: Pulse, dashboard = false) {
  const router = useRouter()
  const [offline, setOffline] = useState(false)
  useEffect(() => {
    let alive = true
    let checking = false
    async function check() {
      if (document.hidden || checking) return
      checking = true
      try {
        if (dashboard) { router.refresh(); return }
        const now = await getTeamPulse()
        if (!alive) return
        setOffline(false)
        if (now.last !== initial.last || now.changed !== initial.changed ||
            now.referrals !== initial.referrals || now.verified !== initial.verified ||
            now.pending !== initial.pending || now.assigned !== initial.assigned) router.refresh()
      } catch { if (alive) setOffline(true) }
      finally { checking = false }
    }
    const timer = setInterval(check, dashboard ? 30000 : 8000)
    document.addEventListener('visibilitychange', check)
    return () => { alive = false; clearInterval(timer); document.removeEventListener('visibilitychange', check) }
  }, [router, initial, dashboard])
  return offline
}

export function TeamBriefing({ pulse }: { pulse: Pulse }) {
  useLiveTeam(pulse, true)
  const actions = [
    { view: 'discussion', icon: MessagesSquare, text: 'Discussion', detail: pulse.unread ? pulse.unread + ' non lu(s)' : 'Écrire à l’équipe' },
    { view: 'sujets', icon: Lightbulb, text: 'Sujets', detail: pulse.assigned + ' à ma charge' },
    { view: 'partenaires', icon: Store, text: 'Partenaires', detail: pulse.pending + ' à valider' },
    { view: 'inviter', icon: UserPlus, text: 'Inviter', detail: pulse.referrals + ' inscription(s)' }
  ]
  return <section className='space-y-3'>
    <div className='flex flex-wrap items-center justify-between gap-2'>
      <h2 className='text-xl font-bold'>Aujourd’hui dans l’équipe</h2>
      <Link href='/admin/equipe?vue=demandes' className='text-sm text-[#e2cd9e] underline'>Demandes de l’admin ({pulse.requests})</Link>
    </div>
    <div className='grid grid-cols-2 gap-3 md:grid-cols-4'>
      {actions.map(({ view, icon: Icon, text, detail }) => <Link key={view} href={'/admin/equipe?vue=' + view}
        className='rounded-2xl border border-[#d6bc87]/30 bg-[#211f1c] p-4 hover:border-[#d6bc87]'>
        <Icon size={20} className='mb-3 text-[#e2cd9e]'/>
        <strong className='block'>{text}</strong><span className='text-sm text-zinc-300'>{detail}</span>
      </Link>)}
    </div>
    <div className='flex flex-wrap gap-2 text-sm'>{[
      ['idea', 'Proposer une idée'], ['bug', 'Remonter un bug'], ['improvement', 'Améliorer Joug'], ['suspicion', 'Profil à vérifier']
    ].map(([value,label]) => <Link key={value} className='rounded-xl border border-white/15 px-3 py-2 hover:bg-white/10' href={'/admin/equipe?vue=' + value}>{label}</Link>)}</div>
  </section>
}

export function ReferralPanel({ pulse }: { pulse: Pulse }) {
  return <section className='space-y-4'>
    <MemberReferralLink team />
    <h3 className='font-semibold'>Mes parrainages</h3>
    <dl className='grid grid-cols-3 gap-2 text-sm'>
      {[[pulse.referrals, 'Inscriptions'], [pulse.recent, 'Sur 7 jours'], [pulse.verified, 'Adresses vérifiées']].map(([n, label]) =>
        <div key={label} className='flex min-w-0 flex-col-reverse rounded-xl border border-white/10 bg-white/[0.04] p-3'>
          <dt className='text-xs text-zinc-300'>{label}</dt><dd className='text-xl font-semibold'>{n}</dd>
        </div>)}
    </dl>
    <p className='text-sm text-zinc-400'>Seuls les comptes créés avec votre lien sont comptés. Les personnes invitées restent libres de choisir leurs notifications.</p>
  </section>
}
