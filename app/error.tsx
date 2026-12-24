'use client'

import { useEffect } from 'react'
import { isStaleDeploymentError, reloadForNewVersion } from '@/lib/stale-deployment'
import { reportClientIncident } from '@/lib/report-client-error'

export default function ErrorPage ({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    if (isStaleDeploymentError(error) && reloadForNewVersion()) return
    reportClientIncident({ type: 'render', name: error.name, message: error.message })
  }, [error])

  return (
    <main className='mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 p-6 text-center text-[#f1eee8]'>
      <h1 className='text-2xl font-bold'>Cette page n’a pas pu s’afficher</h1>
      <p role='alert' className='text-[#aaa69e]'>L’équipe Joug est prévenue automatiquement. Vous pouvez réessayer tout de suite.</p>
      <button type='button' onClick={reset} className='min-h-11 rounded-xl bg-graphite px-5 font-semibold text-graphite-ink'>Réessayer</button>
      <a href='/discover' className='underline'>Revenir à l’accueil</a>
    </main>
  )
}
