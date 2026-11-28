'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { X } from 'lucide-react'
import { BrandLogo } from '@/components/brand-logo'

export const RENAME_SEEN_KEY = 'joug-rename-announcement-seen-v1'
/** Query marker added by the redirect from the former address. */
export const RENAME_SOURCE_PARAM = 'depuis'

/**
 * One-time notice that the site is now called Joug Rencontre. Shown once per
 * browser, and again to anyone arriving through the former address.
 */
export function JougRenameAnnouncement () {
  const [open, setOpen] = useState(false)
  const [redirected, setRedirected] = useState(false)

  useEffect(() => {
    const cameFromFormerAddress = new URLSearchParams(window.location.search).has(RENAME_SOURCE_PARAM)
    let seen = false
    try { seen = window.localStorage.getItem(RENAME_SEEN_KEY) === '1' } catch {}
    setRedirected(cameFromFormerAddress)
    if (cameFromFormerAddress || !seen) setOpen(true)
  }, [])

  const close = () => {
    try { window.localStorage.setItem(RENAME_SEEN_KEY, '1') } catch {}
    setOpen(false)
  }

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  if (!open) return null

  return (
    <div className='fixed inset-0 z-[100] flex items-end justify-center bg-black/70 p-4 sm:items-center' onClick={close}>
      <div
        role='dialog'
        aria-modal='true'
        aria-labelledby='joug-rename-title'
        onClick={event => event.stopPropagation()}
        className='relative w-full max-w-lg rounded-3xl border border-[#d6bc87]/30 bg-[#121318] p-6 text-[#f1eee8] shadow-2xl sm:p-8'
      >
        <button
          type='button'
          onClick={close}
          aria-label='Fermer'
          className='absolute right-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-full text-white/60 hover:bg-white/10 hover:text-white'
        >
          <X className='h-5 w-5' />
        </button>
        <BrandLogo compact priority />
        <h2 id='joug-rename-title' className='mt-5 text-center font-serif text-2xl leading-8'>
          Love Hotel Rencontre devient Joug Rencontre
        </h2>
        {redirected && (
          <p className='mt-3 text-center text-sm text-[#d6bc87]'>
            Vous arrivez de l’ancienne adresse : elle vous mène désormais ici.
          </p>
        )}
        <p className='mt-4 text-sm leading-6 text-white/75'>
          Le cercle change de nom et d’allure. Votre compte, votre profil et vos conversations
          restent les mêmes : vous n’avez rien à refaire.
        </p>
        <ul className='mt-4 list-disc space-y-2 pl-5 text-sm leading-6 text-white/75'>
          <li>Un nouveau nom et une nouvelle charte graphique.</li>
          <li>De nouveaux partenariats : restaurants, établissements et Love Rooms.</li>
          <li>Des événements pour se rencontrer, à deux ou à plusieurs.</li>
        </ul>
        <div className='mt-6 flex flex-col gap-3 sm:flex-row'>
          <button
            type='button'
            onClick={close}
            className='inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-[#d6bc87] px-5 text-sm font-bold text-[#121318]'
          >
            Continuer sur Joug Rencontre
          </button>
          <Link
            href='/lieux'
            onClick={close}
            className='inline-flex min-h-11 flex-1 items-center justify-center rounded-full border border-white/20 px-5 text-sm font-bold'
          >
            Découvrir les lieux
          </Link>
        </div>
      </div>
    </div>
  )
}
