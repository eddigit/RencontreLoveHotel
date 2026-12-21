import { getTeamPulse } from '@/actions/team-stream'
import { TeamBriefing } from '../equipe/team-tools'
import Link from 'next/link'
import { ArrowUpRight, MessageCircle, ShieldCheck } from 'lucide-react'
import { getModeratorDashboard } from '@/actions/moderator-dashboard'
import { AlertForm } from '@/components/moderation/alert-form'
import { MemberContact } from '@/components/moderation/member-contact'
import { AdminHeader } from '@/components/admin-header'
import { AdminChatrouletteStats } from '@/components/admin-chatroulette-stats'
import { AdminTabs } from '@/components/admin-tabs'

const reasons: Record<string, string> = {
  fake_profile: 'Faux profil', harassment: 'Harcèlement', inappropriate_content: 'Contenu inapproprié',
  spam: 'Spam', underage_concern: 'Doute sur l’âge', other: 'Autre signalement'
}

export default async function ModeratorPage() {
  const [data, pulse] = await Promise.all([getModeratorDashboard(), getTeamPulse()])
  const metrics = [
    ['Comptes membres actifs', data.members], ['Inscriptions sur 7 jours', data.registrations],
    ['Membres vus sur 7 jours', data.active], ['Alertes en dossier', data.alerts], ['Signalements hors dossier', data.reports]
  ] as const
  return (
    <main className='admin-shell min-h-screen bg-[#111214] text-[#f2eee6]'>
      <div className='mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-8'>
        <AdminHeader moderation />
        <AdminTabs moderation />
        <TeamBriefing pulse={pulse} />
        <dl className='grid grid-cols-2 gap-3 md:grid-cols-5'>
          {metrics.map(([label, count]) => <div key={label} className='last:col-span-2 md:last:col-span-1 flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.04] p-4'>
            <dt className='text-sm text-zinc-300'>{label}</dt><dd className='mt-4 text-3xl font-semibold tabular-nums'>{count.toLocaleString('fr-FR')}</dd>
          </div>)}
        </dl>
        <div className='grid items-start gap-5 lg:grid-cols-2'>
          <section className='rounded-3xl border border-[#d6bc87]/30 bg-[#211f1c] p-6'>
            <ShieldCheck className='mb-3 text-[#d6bc87]' />
            <h2 className='text-xl font-bold'>Dossiers et alertes</h2>
            <p className='my-3 text-sm leading-6 text-zinc-300'>Consultez les faits signalés, écrivez au membre ou prévenez un administrateur. Les décisions et sanctions restent réservées aux administrateurs.</p>
            <Link href='/moderation' className='inline-flex items-center gap-2 rounded-xl bg-[#e2cd9e] px-4 py-3 text-sm font-bold text-black'>Ouvrir les dossiers <ArrowUpRight size={16} /></Link>
          </section>
          <section id='contact' className='rounded-3xl border border-white/10 bg-white/[0.04] p-6'>
            <MessageCircle className='mb-3 text-[#d6bc87]' />
            <h2 className='text-xl font-bold'>Contacter ou signaler un membre</h2>
            <p className='mt-2 text-sm text-zinc-300'>Saisissez au moins trois caractères du pseudo d’un profil visible.</p>
            <MemberContact />
          </section>
        </div>
        <AdminChatrouletteStats />
        <section id='signalements' className='space-y-3'>
          <h2 className='text-xl font-bold'>Signalements hors dossier</h2>
          {data.reports > data.items.length && <p className='text-sm text-zinc-300'>Les 100 signalements les plus récents sont affichés.</p>}
          {!data.items.length && <p className='text-sm text-zinc-300'>Aucun signalement en attente.</p>}
          {data.items.map(item => <article id={'report-' + item.id} key={item.id} className='rounded-2xl border border-white/10 bg-white/[0.04] p-5 target:border-[#d6bc87]'>
            <div className='flex flex-wrap justify-between gap-2'>
              <h3 className='font-semibold'>{item.kind === 'alert' ? item.reason : reasons[item.reason] || 'Signalement'} · {item.subject}</h3>
              <time className='text-xs text-zinc-300'>{new Date(item.createdAt).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}</time>
            </div>
            <p className='my-3 whitespace-pre-wrap break-words text-sm text-zinc-300'>{item.details || 'Aucun détail fourni.'}</p>
            {item.memberId && <Link className='text-sm underline' href={'/admin/users?member=' + item.memberId}>Voir le membre</Link>}
            <details className='mt-2 space-y-3'><summary className='cursor-pointer text-sm font-semibold text-[#e2cd9e]'>Alerter les administrateurs</summary>
              <AlertForm kind={item.kind} id={item.id} />
            </details>
          </article>)}
        </section>
      </div>
    </main>
  )
}
