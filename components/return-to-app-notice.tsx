'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { getSession } from 'next-auth/react'
import { isInstalledApp, RETURN_TO_APP_PARAM, RETURN_TO_APP_VALUE } from '@/lib/installed-app'

/**
 * After a Google sign-in started from the installed app, the member lands in
 * the phone's in-app browser. This tells them to close it, and the app picks
 * up the new session as soon as it is shown again.
 */
export function ReturnToAppNotice () {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const url = new URL(window.location.href)
    if (url.searchParams.get(RETURN_TO_APP_PARAM) !== RETURN_TO_APP_VALUE) return
    url.searchParams.delete(RETURN_TO_APP_PARAM)
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
    if (!isInstalledApp()) setOpen(true)
  }, [pathname])

  useEffect(() => {
    if (pathname !== '/login' && pathname !== '/register') return
    async function resume () {
      if (document.visibilityState !== 'visible' || !isInstalledApp()) return
      const session = await getSession().catch(() => null)
      if (session?.user) window.location.assign('/discover')
    }
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('focus', resume)
    return () => {
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('focus', resume)
    }
  }, [pathname])

  if (!open) return null

  return (
    <div role='dialog' aria-modal='true' aria-labelledby='return-to-app-title' data-theme-island className='fixed inset-0 z-[200] flex items-center justify-center bg-[#0d0e11] p-6 text-center text-white'>
      <div className='max-w-sm'>
        <p className='text-xs font-bold uppercase tracking-[0.2em] text-[#d6bc87]'>Connexion réussie</p>
        <h2 id='return-to-app-title' className='mt-3 text-2xl font-black'>Revenez dans l’application</h2>
        <p className='mt-4 text-base leading-7 text-white/80'>
          Vous êtes connecté. Touchez la croix en haut à gauche de l’écran pour fermer cette fenêtre et retrouver l’application Joug.
        </p>
        <button type='button' onClick={() => setOpen(false)} className='mt-8 min-h-11 rounded-xl px-5 text-sm font-semibold text-white/70 underline'>
          Continuer ici
        </button>
      </div>
    </div>
  )
}
