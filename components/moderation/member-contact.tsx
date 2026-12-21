'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { contactOrReportMember, findModerationRecipients } from '@/actions/moderator-dashboard'

type Member = { id: string; name: string }

export function MemberContact({ reportOnly = false }: { reportOnly?: boolean }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [members, setMembers] = useState<Member[]>([])
  const [target, setTarget] = useState<Member>()
  const [mode, setMode] = useState<'message' | 'report'>(reportOnly ? 'report' : 'message')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  return (
    <div className='mt-4 space-y-3'>
      <form className='flex flex-wrap gap-2' onSubmit={async event => {
        event.preventDefault()
        setBusy(true)
        setStatus('')
        try {
          const rows = await findModerationRecipients(name)
          setMembers(rows)
          if (!rows.length) setStatus('Aucun membre trouvé.')
        } catch { setStatus('Recherche indisponible.') }
        finally { setBusy(false) }
      }}>
        <input aria-label='Pseudo du membre' type='search' placeholder='Pseudo du membre' required minLength={3} maxLength={80}
          className='min-w-0 flex-1 rounded-xl border border-white/20 bg-black/25 px-3 py-2 text-sm'
          value={name} disabled={busy} onChange={event => {
            setName(event.target.value); setMembers([]); setTarget(undefined); setStatus(''); setText('')
          }} />
        <Button type='submit' variant='outline' disabled={busy || name.trim().length < 3}>Rechercher</Button>
      </form>
      {members.map(member => <button key={member.id} disabled={busy} type='button' aria-pressed={target?.id === member.id}
        className='mr-2 rounded-full border border-white/20 px-3 py-2 text-sm aria-pressed:border-[#d6bc87] aria-pressed:text-[#d6bc87]'
        onClick={() => { setTarget(member); setText(''); setStatus('') }}>
        {member.name} · {member.id.slice(0, 8)}
      </button>)}
      {target && <form className='space-y-3' onSubmit={async event => {
        event.preventDefault()
        if (busy) return
        setBusy(true)
        setStatus('')
        try {
          await contactOrReportMember(target.id, mode, text)
          setStatus(mode === 'message' ? 'Message envoyé à ' + target.name + '.' : 'Signalement enregistré et transmis à l’équipe.')
          setText('')
          setMembers([])
          setTarget(undefined)
          setName('')
          router.refresh()
        } catch { setStatus('Envoi impossible. Vérifiez le destinataire et le texte.') }
        finally { setBusy(false) }
      }}>
        {!reportOnly && <select aria-label='Action' disabled={busy} value={mode} onChange={event => {
          setMode(event.target.value === 'report' ? 'report' : 'message'); setText(''); setStatus('')
        }} className='w-full rounded-xl border border-white/20 bg-[#17191d] p-3 text-sm'>
          <option value='message'>Message individuel</option><option value='report'>Nouveau signalement</option>
        </select>}
        <label className='block text-sm'>
          {mode === 'message' ? 'Notification interne pour ' + target.name : 'Faits observés concernant ' + target.name + ' · équipe de modération uniquement'}
          <textarea value={text} onChange={event => setText(event.target.value)} required minLength={8} maxLength={1000}
            disabled={busy} className='mt-2 min-h-28 w-full rounded-xl border border-white/15 bg-black/20 p-3' />
        </label>
        <Button disabled={busy || text.trim().length < 8}>{mode === 'message' ? 'Envoyer au membre' : 'Signaler à l’équipe'}</Button>
      </form>}
      <p role='status' className='text-sm text-[#e2cd9e]'>{status}</p>
    </div>
  )
}
