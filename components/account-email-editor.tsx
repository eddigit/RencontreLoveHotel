'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cancelEmailChange, confirmEmailChange, requestEmailChange } from '@/actions/account-email-actions'

export function AccountEmailEditor ({ email, hasPassword, pendingEmail }: {
  email: string
  hasPassword: boolean
  pendingEmail: string | null
}) {
  const router = useRouter()
  const { update } = useSession()
  const [step, setStep] = useState<'view' | 'edit' | 'confirm'>(pendingEmail ? 'confirm' : 'view')
  const [destination, setDestination] = useState(pendingEmail || '')
  const [saved, setSaved] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const confirming = step === 'confirm'
  const form = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (step === 'view' || !form.current?.offsetHeight) return
    form.current.scrollIntoView({ block: 'center' })
  }, [step])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      if (!confirming) {
        const result = await requestEmailChange(destination, String(data.get('password')))
        if (!result.ok) return setError(result.error)
        setDestination(result.email)
        setStep('confirm')
        return
      }
      const result = await confirmEmailChange(destination, String(data.get('code')))
      if (!result.ok) return setError(result.error)
      setSaved(result.email)
      setDestination('')
      setStep('view')
      await update().catch(() => undefined)
      router.refresh()
    } catch {
      setError('Impossible de terminer la demande. Actualisez la page et réessayez.')
    } finally {
      setBusy(false)
    }
  }

  async function cancel() {
    setBusy(true)
    try {
      if (confirming) await cancelEmailChange(destination)
      setStep('view')
      setError('')
      setDestination('')
    } catch {
      setError('Annulation impossible. Réessayez dans quelques instants.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby='account-email-title' className='mt-4 rounded-2xl border border-[#3b3b38] bg-[#111821] p-4'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='min-w-0'>
          <h4 id='account-email-title' className='text-sm text-[#c9c7c2]'>Adresse e-mail du compte</h4>
          <p className='mt-1 font-bold [overflow-wrap:anywhere]'>{saved || email}</p>
        </div>
        {step === 'view' && (
          <Button type='button' variant='outline' disabled={busy} onClick={() => { setStep('edit'); setSaved('') }}>
            <Pencil aria-hidden='true' className='mr-2 h-4 w-4' /> Modifier mon adresse
          </Button>
        )}
      </div>
      {saved && <p role='status' className='mt-3 text-sm text-[#94ffc9]'>Adresse confirmée. Utilisez-la pour vos prochaines connexions. Vos préférences sont conservées.</p>}
      {step !== 'view' && (
        <form ref={form} key={step} onSubmit={submit} className='mt-4 space-y-4 border-t border-[#3b3b38] pt-4 text-sm'>
          {confirming ? (
            <>
              <p role='status' className='[overflow-wrap:anywhere]'>Saisissez le code à 6 chiffres envoyé à <strong>{destination}</strong>. Il est valable 15 minutes. Votre adresse ne changera qu’après confirmation.</p>
              <label className='block'>Code de confirmation
                <Input name='code' type='text' autoComplete='one-time-code' inputMode='numeric' required pattern='[0-9]{6}' maxLength={6} autoFocus className='mt-1 max-w-48 tracking-widest' />
              </label>
              <p className='text-[#c9c7c2]'>Aucun code reçu ? Vérifiez vos indésirables ou annulez pour recommencer.</p>
            </>
          ) : hasPassword ? (
            <>
              <p>Cette adresse sert à vous connecter et à recevoir vos e-mails Joug. Vous devrez confirmer la nouvelle adresse avec un code.</p>
              <label className='block'>Nouvelle adresse e-mail
                <Input type='email' name='email' autoComplete='email' maxLength={255} required autoFocus value={destination} onChange={event => setDestination(event.target.value)} className='mt-1' />
              </label>
              <label className='block'>Mot de passe Joug actuel
                <Input type='password' name='password' autoComplete='current-password' required className='mt-1' />
              </label>
              <Link className='inline-block text-[#d6bc87] underline' href='/forgot-password'>Mot de passe oublié ?</Link>
            </>
          ) : (
            <p>Pour conserver l’accès à votre compte après le changement, <Link className='text-[#d6bc87] underline' href='/forgot-password'>créez un mot de passe Joug</Link> avec votre adresse actuelle, puis revenez ici.</p>
          )}
          {error && <p role='alert' className='text-[#ffb2d9]'>{error}</p>}
          <div className='flex flex-wrap gap-2'>
            {(hasPassword || confirming) && (
              <Button type='submit' disabled={busy} className='bg-graphite text-graphite-ink hover:bg-graphite-hover'>
                {busy ? 'En cours…' : confirming ? 'Confirmer mon adresse' : 'Envoyer le code'}
              </Button>
            )}
            <Button type='button' variant='ghost' disabled={busy} onClick={cancel}>Annuler</Button>
          </div>
        </form>
      )}
    </section>
  )
}
