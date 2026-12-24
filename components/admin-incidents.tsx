'use client'

import { useEffect, useState } from 'react'
import { listIncidents, type AdminIncident } from '@/actions/incident-actions'

const severityLabels = { P0: 'P0 · plateforme indisponible', P1: 'P1 · fonction essentielle bloquée', P2: 'P2 · fonctionnement dégradé', P3: 'P3 · anomalie mineure' }
const dateFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })

export function AdminIncidents () {
  const [incidents, setIncidents] = useState<AdminIncident[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    listIncidents().then(setIncidents).catch(() => setError(true))
  }, [])

  if (error) return <p role='alert' className='text-red-200'>Impossible de charger les incidents. Rechargez la page.</p>
  if (!incidents) return <p className='text-white/60'>Chargement des incidents…</p>

  const open = incidents.filter(item => item.status === 'open' && !item.is_test)
  return (
    <section className='space-y-4'>
      <h1 className='text-2xl font-black'>Incidents</h1>
      <p className='text-white/62'>{open.length ? `${open.length} incident${open.length > 1 ? 's' : ''} en cours.` : 'Aucun incident en cours.'} Relevé automatique, sans contenu ni identité de membre.</p>
      <ul className='space-y-3'>
        {incidents.map(item => (
          <li key={item.id} className={`rounded-2xl border border-white/10 bg-white/[0.045] p-4 ${item.status === 'resolved' ? 'opacity-60' : ''}`}>
            <p className='text-sm font-semibold text-[#d6bc87]'>
              {severityLabels[item.severity]} · {item.status === 'open' ? 'en cours' : 'résolu'}{item.is_test ? ' · test' : ''}{item.plane_key ? ` · ${item.plane_key}` : ''}
            </p>
            <p className='mt-1 break-words font-semibold'>{item.title}</p>
            <p className='mt-1 text-sm text-white/62'>
              {item.route || 'Sans page'} · version {item.release || 'inconnue'} · {item.occurrences} fois · {item.members} membre{item.members > 1 ? 's' : ''}
              {item.reopened_count ? ` · rouvert ${item.reopened_count} fois` : ''}
            </p>
            <p className='mt-1 text-sm text-white/62'>
              Du {dateFormat.format(new Date(item.first_seen_at))} au {dateFormat.format(new Date(item.last_seen_at))}{item.resolution ? ` · ${item.resolution}` : ''}
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}
