'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Lock, X } from 'lucide-react'
import {
  getMessagingRecoveryDetail,
  type MessagingDetailMetric,
  type MessagingDetailRow,
  type MessagingRecoveryScale
} from '@/actions/messaging-recovery-actions'

const formatter = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
const when = (value: string | null) => (value ? formatter.format(new Date(value)) : '—')

/** What stands behind an indicator: the members, the dates and the volumes. Never the messages. */
export function AdminMessagingDetail ({
  metric,
  title,
  scale,
  periodLabel,
  onClose
}: {
  metric: MessagingDetailMetric
  title: string
  scale: MessagingRecoveryScale
  periodLabel: string
  onClose: () => void
}) {
  const [rows, setRows] = useState<MessagingDetailRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setRows(null)
    setError(null)
    getMessagingRecoveryDetail({ scale, metric })
      .then(result => { if (active) setRows(result) })
      .catch(() => { if (active) setError('Impossible de charger le détail.') })
    return () => { active = false }
  }, [metric, scale])

  return (
    <section aria-labelledby='messaging-detail-title' className='rounded-2xl border border-[#d6bc87]/30 bg-[#141519] p-4 sm:p-5'>
      <div className='flex items-start justify-between gap-3'>
        <div>
          <h3 id='messaging-detail-title' className='text-lg font-black'>{title}</h3>
          <p className='mt-1 text-sm text-muted-foreground'>{periodLabel} · {rows ? `${rows.length}${rows.length === 100 ? ' premières' : ''} ligne(s)` : 'chargement…'}</p>
        </div>
        <button type='button' onClick={onClose} aria-label='Fermer le détail' className='grid size-11 place-items-center rounded-xl text-muted-foreground hover:bg-white/10'>
          <X aria-hidden className='h-5 w-5' />
        </button>
      </div>
      <p className='mt-3 flex items-center gap-2 text-xs text-muted-foreground'>
        <Lock aria-hidden className='h-3.5 w-3.5' /> Le contenu des messages n’est jamais affiché : membres, dates et volumes uniquement.
      </p>

      {error ? <p role='alert' className='mt-4 text-sm text-[#ffb3b2]'>{error}</p> : null}
      {rows && rows.length === 0 ? <p className='mt-4 text-sm text-muted-foreground'>Rien sur cette période.</p> : null}

      {rows && rows.length > 0 ? (
        <ul className='mt-4 divide-y divide-white/10'>
          {rows.map(row => (
            <li key={row.key} className='flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4'>
              <div className='min-w-0'>
                <p className='font-semibold'>
                  {row.members.length === 0 ? 'Membres supprimés' : row.members.map((member, index) => (
                    <span key={member.id}>
                      {index > 0 ? <span className='px-1.5 text-muted-foreground'>↔</span> : null}
                      <Link href={`/profile/${member.id}`} className='text-[#d6bc87] hover:underline'>{member.name}</Link>
                    </span>
                  ))}
                </p>
                {metric === 'acceptedMatches' ? (
                  <p className='text-xs text-muted-foreground'>Match accepté le {when(row.acceptedAt)}</p>
                ) : (
                  <p className='text-xs text-muted-foreground'>
                    Ouverte le {when(row.createdAt)} · dernier message le {when(row.lastMessageAt)}
                  </p>
                )}
              </div>
              {metric !== 'acceptedMatches' ? (
                <div className='flex shrink-0 flex-wrap gap-2 text-xs'>
                  <span className='rounded-full bg-white/[0.06] px-2.5 py-1'>{row.periodMessages} message(s) sur la période</span>
                  <span className='rounded-full bg-white/[0.06] px-2.5 py-1'>{row.totalMessages} au total</span>
                  <span className={`rounded-full px-2.5 py-1 ${row.periodSenders >= 2 ? 'bg-emerald-500/10 text-emerald-300' : 'bg-white/[0.06] text-muted-foreground'}`}>
                    {row.periodSenders >= 2 ? 'Échange des deux côtés' : 'Sans réponse sur la période'}
                  </span>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
