'use client'

import { Suspense, useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Bug, CheckCircle2, Clock3, Inbox, Lightbulb, Wrench } from 'lucide-react'
import { getMyCommunityFeedback, type MyCommunityFeedback } from '@/actions/community-feedback-actions'
import { CommunityFeedbackWidget } from '@/components/community-feedback-widget'
import MainLayout from '@/components/layout/main-layout'
import { ProtectedRoute } from '@/components/protected-route'
import { useAuth } from '@/contexts/auth-context'

const STATUS: Record<MyCommunityFeedback['items'][number]['status'], { label: string; tone: string }> = {
  open: { label: 'Reçu par l’équipe', tone: 'border-white/20 text-white/80' },
  in_progress: { label: 'En cours de traitement', tone: 'border-[#d6bc87]/50 text-[#d6bc87]' },
  resolved: { label: 'Traité', tone: 'border-emerald-400/40 text-emerald-300' }
}

const PROMISES = [
  { icon: Lightbulb, title: 'Une idée', text: 'Un lieu, une sortie, une fonction qui vous manque : dites-le en quelques mots.' },
  { icon: Wrench, title: 'Une amélioration', text: 'Quelque chose fonctionne mais pourrait être plus simple ou plus clair.' },
  { icon: Bug, title: 'Un bug', text: 'Quelque chose ne marche pas : décrivez ce que vous avez fait et ce qui s’est passé.' }
]

function IdeaBox () {
  const { user } = useAuth()
  const params = useSearchParams()
  const initialKind = params.get('type') === 'bug' ? 'bug' : 'suggestion'
  const originPage = params.get('from') || '/boite-a-idees'
  const [mine, setMine] = useState<MyCommunityFeedback | null>(null)
  const [unavailable, setUnavailable] = useState(false)

  const load = useCallback(() => {
    getMyCommunityFeedback().then(result => { setMine(result); setUnavailable(false) }).catch(() => setUnavailable(true))
  }, [])
  useEffect(() => { load() }, [load])

  return (
    <ProtectedRoute>
      <MainLayout user={user}>
        <main className='mx-auto min-h-screen w-full max-w-5xl px-4 py-10 text-[#f1eee8]'>
          <p className='text-xs font-bold uppercase tracking-[0.2em] text-[#d6bc87]'>Support Joug</p>
          <h1 className='mt-2 font-serif text-4xl'>Boîte à idées</h1>
          <p className='mt-3 max-w-2xl leading-7 text-white/75'>
            Idées, améliorations, bugs : chaque message arrive à l’équipe Joug, qui le lit et vous indique ici où il en est.
          </p>

          <ul className='mt-6 grid gap-3 sm:grid-cols-3'>
            {PROMISES.map(({ icon: Icon, title, text }) => (
              <li key={title} className='rounded-2xl border border-white/10 bg-white/[0.04] p-4'>
                <Icon aria-hidden='true' className='h-5 w-5 text-[#d6bc87]' />
                <h2 className='mt-2 font-bold'>{title}</h2>
                <p className='mt-1 text-sm leading-6 text-white/70'>{text}</p>
              </li>
            ))}
          </ul>

          {mine && mine.followUp.received > 0 ? (
            <dl className='mt-6 grid grid-cols-3 gap-3 text-center' aria-label='Suivi par l’équipe Joug'>
              {[
                { icon: Inbox, label: 'retours reçus', value: mine.followUp.received },
                { icon: Clock3, label: 'en cours', value: mine.followUp.inProgress },
                { icon: CheckCircle2, label: 'traités', value: mine.followUp.resolved }
              ].map(({ icon: Icon, label, value }) => (
                <div key={label} className='rounded-2xl border border-white/10 p-4'>
                  <Icon aria-hidden='true' className='mx-auto h-5 w-5 text-[#d6bc87]' />
                  <dd className='mt-1 text-2xl font-black'>{value.toLocaleString('fr-FR')}</dd>
                  <dt className='text-xs text-white/60'>{label}</dt>
                </div>
              ))}
            </dl>
          ) : null}

          <div className='mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'>
            <div onSubmitCapture={() => window.setTimeout(load, 1500)}>
              <CommunityFeedbackWidget initialKind={initialKind} originPage={originPage} />
            </div>

            <section aria-labelledby='my-feedback-title' className='rounded-2xl border border-white/10 bg-white/[0.04] p-5'>
              <h2 id='my-feedback-title' className='font-black'>Mes retours</h2>
              {unavailable ? (
                <p className='mt-3 text-sm text-white/70'>Le suivi de vos retours est momentanément indisponible.</p>
              ) : !mine ? (
                <div className='mt-3 h-24 animate-pulse rounded-xl bg-white/5' />
              ) : mine.items.length === 0 ? (
                <p className='mt-3 text-sm leading-6 text-white/70'>Vous n’avez encore rien envoyé. Votre premier retour apparaîtra ici avec son suivi.</p>
              ) : (
                <ul className='mt-3 space-y-3'>
                  {mine.items.map(item => (
                    <li key={item.id} className='rounded-xl border border-white/10 p-3'>
                      <div className='flex flex-wrap items-center justify-between gap-2 text-xs'>
                        <span className='font-bold'>{item.kind === 'bug' ? 'Bug signalé' : 'Idée ou amélioration'} · {new Date(item.createdAt).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })}</span>
                        <span className={`rounded-full border px-2 py-0.5 ${STATUS[item.status].tone}`}>{STATUS[item.status].label}</span>
                      </div>
                      <p className='mt-2 line-clamp-4 whitespace-pre-wrap text-sm leading-6 text-white/75'>{item.message}</p>
                      {item.reply && (
                        <div className='mt-3 rounded-lg border-l-2 border-[#d6bc87] bg-white/[0.04] p-3'>
                          <p className='text-xs font-bold text-[#d6bc87]'>Réponse de Support Joug</p>
                          <p className='mt-1 whitespace-pre-wrap text-sm leading-6 text-white/90'>{item.reply}</p>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </main>
      </MainLayout>
    </ProtectedRoute>
  )
}

export default function IdeaBoxPage () {
  return <Suspense fallback={null}><IdeaBox /></Suspense>
}
