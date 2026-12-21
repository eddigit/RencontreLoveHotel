'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { LEGAL_POLICY_VERSIONS } from '@/lib/legal-policy'
import { userRegistrationSchema } from '@/lib/validation'

export function ActivationForm() {
  const token = useRef('')
  const [step, setStep] = useState<'loading' | 'missing' | 'form' | 'busy' | 'done'>('loading')
  const [error, setError] = useState('')
  useEffect(() => {
    // The fragment never reaches HTTP access logs or referrers. No persistent browser storage.
    if (!token.current) token.current = new URLSearchParams(location.hash.slice(1)).get('invitation') || ''
    if (location.hash) history.replaceState(history.state, '', location.pathname)
    setStep(token.current ? 'form' : 'missing')
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (step !== 'form') return
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') || '').trim()
    const password = String(form.get('password') || '')
    const fields = userRegistrationSchema.pick({ name: true, password: true }).safeParse({ name, password })
    if (!fields.success) return setError(fields.error.issues[0].message)
    if (new TextEncoder().encode(password).length > 72) return setError('Choisissez un mot de passe plus court (72 octets maximum).')
    if (password !== form.get('confirm')) return setError('Les deux mots de passe sont différents.')
    setStep('busy')
    setError('')
    try {
      const response = await fetch('/api/account/activate-moderator', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: token.current, name, password, consent: {
          adult: form.has('adult'), terms: form.has('terms'), antiSolicitation: form.has('antiSolicitation'),
          versions: LEGAL_POLICY_VERSIONS
        } })
      })
      if (response.ok && (await response.json()).success) {
        token.current = ''
        setStep('done')
        return
      }
      setError(response.status === 400
        ? 'Lien expiré, invalide ou déjà utilisé. Si votre compte est déjà activé, connectez-vous. Sinon, demandez un nouveau lien à l’administrateur.'
        : 'Activation momentanément indisponible. Réessayez dans quelques minutes.')
    } catch {
      setError('Connexion interrompue. Vérifiez votre connexion et réessayez.')
    }
    setStep('form')
  }

  return <section className='space-y-5 rounded-3xl border border-white/10 bg-[#130d18]/95 p-6 text-white shadow-xl sm:p-8'>
    <h1 className='text-center text-2xl font-bold'>{step === 'done' ? 'Votre compte est activé' : 'Activer mon compte Joug'}</h1>
    {step === 'loading' && <p role='status'>Ouverture de votre invitation…</p>}
    {step === 'missing' && <p>Ouvrez le lien personnel reçu par e-mail pour activer votre compte. Si vous avez actualisé cette page, rouvrez le lien d’origine.</p>}
    {step === 'done' && <p role='status'>Connectez-vous avec votre adresse e-mail et le mot de passe que vous venez de choisir. Vous retrouverez la modération dans votre menu.</p>}
    {(step === 'form' || step === 'busy') && <form onSubmit={submit} className='space-y-4'>
      <p className='text-sm text-zinc-300'>Bienvenue dans l’équipe de modération. Votre pseudo sera visible par les autres membres.</p>
      <label className='block text-sm'>Pseudo<Input className='mt-1' name='name' autoComplete='nickname' required minLength={2} maxLength={50} /></label>
      <label className='block text-sm'>Mot de passe<Input className='mt-1' name='password' type='password' required autoComplete='new-password' minLength={8} maxLength={72} />
        <span className='text-xs text-zinc-300'>8 caractères minimum, dont une majuscule, une minuscule et un chiffre.</span></label>
      <label className='block text-sm'>Confirmer le mot de passe<Input className='mt-1' name='confirm' type='password' required autoComplete='new-password' /></label>
      <div className='space-y-3 text-sm text-zinc-200 [&_a]:underline [&_input]:mt-1 [&_input]:accent-[#d6bc87] [&_label]:flex [&_label]:items-start [&_label]:gap-3'>
        <label><input required type='checkbox' name='adult' />Je certifie avoir au moins 18 ans.</label>
        <label><input required type='checkbox' name='terms' /><span>J’accepte les <a href='/terms' target='_blank' rel='noreferrer'>conditions d’utilisation</a> et la <a href='/privacy' target='_blank' rel='noreferrer'>politique de confidentialité</a>.</span></label>
        <label><input required type='checkbox' name='antiSolicitation' />J’accepte l’interdiction de toute sollicitation sexuelle contre argent, cadeau, service ou avantage.</label>
      </div>
      {error && <p role='alert' className='text-sm text-rose-300'>{error}</p>}
      <Button className='w-full' type='submit' disabled={step === 'busy'}>{step === 'busy' ? 'Activation…' : 'Activer mon compte'}</Button>
    </form>}
    <Link href='/login' className='block text-center text-sm text-[#d6bc87] underline'>Se connecter</Link>
  </section>
}
