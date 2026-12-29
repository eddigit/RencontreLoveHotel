'use client'

import { useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Check, Copy } from 'lucide-react'

export function MemberReferralLink({ team = false }: {team?: boolean}) {
  const input = useRef<HTMLInputElement>(null)
  const [link, setLink] = useState<string | null>(null)
  const [copyState, setCopyState] = useState<'ready' | 'copied' | 'manual'>('ready')

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch('/api/member-referral-link', { signal: controller.signal })
        if (!response.ok) throw new Error()
        const data = await response.json()
        setLink(typeof data.link === 'string' ? data.link : '')
      } catch {
        if (!controller.signal.aborted) setLink('')
      }
    }
    void load()
    return () => controller.abort()
  }, [])

  async function copyLink() {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
      setCopyState('copied')
    } catch {
      input.current?.focus()
      input.current?.select()
      setCopyState('manual')
    }
  }

  async function share() {
    if (!link) return
    if (!navigator.share) return copyLink()
    try {
      await navigator.share({ title: 'Rejoindre Joug', text: 'Je t’invite à rejoindre Joug ! Crée ton compte gratuitement et découvre les événements du cercle.', url: link })
    } catch (error) {
      if ((error as Error).name !== 'AbortError') await copyLink()
    }
  }

  if (link === null) return <p role='status'>Préparation de votre lien personnel…</p>
  if (!link) return <p className='text-sm text-[#c9c7c2]'>Le lien de parrainage est temporairement indisponible.</p>
  return (
    <section aria-label='Parrainage facultatif' className='rounded-2xl border border-[#41454b] bg-[#111821] p-5 text-[#ecebe7]'>
      <h2 className='text-lg font-bold'>Inviter une personne au cercle</h2>
      <p className='mt-1 text-sm text-[#c9c7c2]'>{team ? 'Votre lien personnel ouvre une inscription gratuite pour les adultes. Il crée un compte membre, sans accès à la modération.' : 'Ce lien et ce QR code sont liés à votre compte. Réservez-les à une personne majeure de confiance.'}</p>
      <div className='mt-3 flex gap-2'>
        <input ref={input} aria-label='Lien de parrainage' readOnly value={link} className='min-w-0 flex-1 rounded-lg border border-[#41454b] bg-[#0a0f15] px-3 text-sm' />
        <button type='button' onClick={copyLink} className='inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#c1121f] px-4 text-sm font-semibold text-white'>
          {copyState === 'copied' ? <Check className='size-4' /> : <Copy className='size-4' />}
          {copyState === 'copied' ? 'Copié' : 'Copier'}
        </button>
      </div>
      <div className='mt-3 flex flex-wrap gap-3'>
        <button type='button' className='mt-3 rounded-xl border border-white/20 px-4 py-2 text-sm' onClick={share}>Partager mon invitation</button>
        <details className='mt-3'>
          <summary className='cursor-pointer rounded-xl border border-white/20 px-4 py-2 text-sm'>Mon QR code</summary>
          <QRCodeSVG value={link} size={224} marginSize={4} title='Invitation personnelle à rejoindre le cercle' className='mt-3 max-w-full h-auto' />
        </details>
      </div>
      {copyState === 'manual' && <p role='status' className='mt-2 text-sm'>Le lien est sélectionné. Utilisez la commande Copier de votre appareil.</p>}
    </section>
  )
}
