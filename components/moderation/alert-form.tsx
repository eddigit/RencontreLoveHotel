'use client'

import { useState } from 'react'
import { flagForAdmin } from '@/actions/moderator-dashboard'
import { sendOfficialModerationMessage } from '@/actions/moderation-investigation-actions'
import { Button } from '@/components/ui/button'

export function AlertForm({ kind, id }: {kind: 'report' | 'alert' | 'investigation'; id: string}) {
  const [message, setMessage] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  return (
    <form className='space-y-3' onSubmit={async event => {
      event.preventDefault()
      if (busy) return
      setBusy(true)
      setStatus('')
      try {
        if (message) await sendOfficialModerationMessage(id, text)
        else await flagForAdmin(kind, id, text)
        setText('')
        setStatus(message ? 'Message officiel envoyé au membre.' : 'Alerte transmise aux administrateurs.')
      } catch {
        setStatus('Envoi impossible. Vérifiez que le dossier est toujours ouvert.')
      } finally {
        setBusy(false)
      }
    }}>
      {kind === 'investigation' && <select aria-label='Destinataire' disabled={busy} value={message ? 'member' : 'admin'}
        onChange={event => { setMessage(event.target.value === 'member'); setText(''); setStatus('') }}
        className='w-full rounded-xl border border-white/20 bg-[#17191d] p-3 text-sm'>
        <option value='admin'>Alerter les administrateurs</option>
        <option value='member'>Écrire au membre concerné</option>
      </select>}
      <label className='block text-sm'>
        {message ? 'Message officiel au membre' : 'Faits à transmettre aux administrateurs'}
        <textarea required minLength={8} maxLength={1000} disabled={busy} value={text}
          onChange={event => setText(event.target.value)} className='mt-2 min-h-24 w-full rounded-xl border border-white/15 bg-black/20 p-3' />
      </label>
      <Button disabled={busy || text.trim().length < 8}>{busy ? 'Envoi…' : message ? 'Envoyer au membre' : 'Transmettre l’alerte'}</Button>
      <p role='status' className='text-sm'>{status}</p>
    </form>
  )
}
