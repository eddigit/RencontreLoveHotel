'use client'

import { useState } from 'react'
import { inviteModerator } from '@/actions/moderator-invitations'
import { Button } from '@/components/ui/button'

export function Invitations({ accounts }: { accounts: { id: string; email: string; issued: boolean }[] }) {
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState<string[]>([])
  const [message, setMessage] = useState('')
  if (!accounts.length) return null
  return <section className='my-5 rounded-2xl border border-white/15 bg-white/5 p-5 text-white'>
    <h2 className='font-semibold'>Invitations à la modération</h2>
    <p className='mb-3 text-sm text-zinc-300'>Accès en attente. Chaque lien est personnel et valable 24 h. Le renvoi remplace le lien précédent.</p>
    {accounts.map(({ id, email, issued }) => <div key={id} className='flex flex-wrap items-center justify-between gap-2 border-t border-white/10 py-3'>
      <span className='break-all text-sm'>{email}</span>
      {sent.includes(id) ? <span>E-mail envoyé</span> : <Button disabled={busy} onClick={async () => {
        if (!window.confirm((issued ? 'Remplacer le lien et renvoyer' : 'Envoyer') + ' l’invitation à ' + email + ' ?')) return
        setBusy(true)
        setMessage('')
        try {
          if (await inviteModerator(id, issued)) {
            setSent(current => [...current, id])
            setMessage('Envoi accepté. L’accès reste en attente de confirmation.')
          } else setMessage('Envoi non confirmé. Actualisez la page et attendez cinq minutes avant de réessayer.')
        } catch {
          setMessage('Envoi non confirmé. Actualisez la page pour vérifier son état.')
        } finally {
          setBusy(false)
        }
      }}>{issued ? 'Renvoyer le lien' : 'Envoyer le lien'}</Button>}
    </div>)}
    <p role='status' className='text-sm'>{message}</p>
  </section>
}
