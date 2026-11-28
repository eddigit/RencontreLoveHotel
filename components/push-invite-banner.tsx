'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { Bell, X } from 'lucide-react'
import { useAuth } from '@/contexts/auth-context'
import { isInstalledApp } from '@/lib/installed-app'
import { usePushNotifications } from '@/components/push-notifications-card'

const DISMISSED_KEY = 'joug-push-invite-dismissed-v1'
const PAGES = ['/discover', '/messages']

/** One discreet invitation, inside the installed app only, until the member answers or closes it. */
export function PushInviteBanner () {
  const pathname = usePathname() || ''
  const { user } = useAuth()
  const [eligible, setEligible] = useState(false)

  useEffect(() => {
    let dismissed = false
    try { dismissed = window.localStorage.getItem(DISMISSED_KEY) === '1' } catch {}
    setEligible(Boolean(user) && isInstalledApp() && !dismissed && PAGES.includes(pathname))
  }, [pathname, user])

  if (!eligible) return null
  return <PushInviteCard onClose={() => {
    try { window.localStorage.setItem(DISMISSED_KEY, '1') } catch {}
    setEligible(false)
  }} />
}

function PushInviteCard ({ onClose }: { onClose: () => void }) {
  const { state, busy, enable } = usePushNotifications()
  if (state !== 'off') return null

  return (
    <div role='region' aria-label='Activer les notifications' className='fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-lg items-center gap-3 rounded-2xl border border-[#d6bc87]/35 bg-[#16171b]/95 p-3 text-white shadow-2xl backdrop-blur-xl lg:hidden'>
      <Bell aria-hidden className='h-5 w-5 shrink-0 text-[#d6bc87]' />
      <p className='min-w-0 flex-1 text-sm leading-5'>Soyez prévenu d’un nouveau message, discrètement, sans nom ni contenu.</p>
      <button type='button' onClick={async () => { await enable(); onClose() }} disabled={busy} className='min-h-11 shrink-0 rounded-xl bg-[#d6bc87] px-3 text-sm font-black text-black disabled:opacity-60'>Activer</button>
      <button type='button' onClick={onClose} aria-label='Fermer' className='grid size-11 shrink-0 place-items-center rounded-xl text-white/70'><X aria-hidden className='h-5 w-5' /></button>
    </div>
  )
}
