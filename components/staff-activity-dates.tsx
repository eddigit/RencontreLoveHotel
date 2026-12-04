'use client'

import { useState } from 'react'
import { getStaffMemberActivityDates } from '@/actions/member-activity-dates'

const clock = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' })

export function StaffActivityDates({ memberId }: { memberId: string }) {
  const [dates, setDates] = useState<Awaited<ReturnType<typeof getStaffMemberActivityDates>> | null>(null)
  const [error, setError] = useState(false)
  const format = (date: string | null) => date ? clock.format(new Date(date)) : 'Non enregistrée'
  return <details className="my-1 text-xs" onToggle={async event => {
    if (!event.currentTarget.open) return
    setError(false)
    try { setDates(await getStaffMemberActivityDates(memberId)) } catch { setError(true) }
  }}>
    <summary className="cursor-pointer">Activité · équipe</summary>
    {error ? <p>Dates indisponibles.</p> : dates ? <dl aria-label="Heure de Paris">
      <dt>Dernière connexion réussie</dt><dd>{format(dates.login)}</dd>
      <dt>Dernière activité observée</dt><dd>{format(dates.activity)} · heure de Paris</dd>
    </dl> : <p>Chargement…</p>}
  </details>
}
