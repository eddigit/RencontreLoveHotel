'use client'

import { useEffect } from 'react'
import { reportClientIncident } from '@/lib/report-client-error'

export default function GlobalError ({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reportClientIncident({ type: 'render', name: error.name, message: error.message }) }, [error])
  return (
    <html lang='fr'>
      <body style={{ background: '#0d0e11', color: '#f1eee8', fontFamily: 'sans-serif', textAlign: 'center', padding: '20vh 24px' }}>
        <h1>Joug rencontre un problème</h1>
        <p role='alert'>L’équipe est prévenue automatiquement.</p>
        <button type='button' onClick={reset} style={{ padding: '12px 20px', borderRadius: 12 }}>Réessayer</button>
      </body>
    </html>
  )
}
