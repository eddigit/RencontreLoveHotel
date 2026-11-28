'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { Download, Share, X } from 'lucide-react'

const DISMISSED_KEY = 'joug-install-banner-dismissed-v1'
const MEMBER_PATHS = ['/discover', '/members', '/messages', '/matches', '/profile', '/events', '/notifications', '/boite-a-idees']

interface InstallationPrompt extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/**
 * Invites a member browsing on a phone to add Joug to the home screen. Android
 * gets the browser's own install dialog; on iPhone, Apple only allows the
 * manual route, so the steps are spelled out.
 */
export function InstallAppBanner () {
  const pathname = usePathname() || ''
  const [visible, setVisible] = useState(false)
  const [isIphone, setIsIphone] = useState(false)
  const [prompt, setPrompt] = useState<InstallationPrompt | null>(null)

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    const agent = navigator.userAgent
    const iphone = /iPhone|iPad|iPod/i.test(agent)
    const phone = iphone || /Android/i.test(agent)
    let dismissed = false
    try { dismissed = window.localStorage.getItem(DISMISSED_KEY) === '1' } catch {}
    setIsIphone(iphone)
    // iPhone: always manual. Android: wait for the browser to say it can install.
    if (phone && iphone && !standalone && !dismissed) setVisible(true)

    function ready (event: Event) {
      event.preventDefault()
      setPrompt(event as InstallationPrompt)
      if (phone && !standalone && !dismissed) setVisible(true)
    }
    function done () { setVisible(false) }
    window.addEventListener('beforeinstallprompt', ready)
    window.addEventListener('appinstalled', done)
    return () => {
      window.removeEventListener('beforeinstallprompt', ready)
      window.removeEventListener('appinstalled', done)
    }
  }, [])

  function dismiss () {
    try { window.localStorage.setItem(DISMISSED_KEY, '1') } catch {}
    setVisible(false)
  }

  async function install () {
    if (!prompt) return
    try {
      await prompt.prompt()
      await prompt.userChoice
    } finally {
      setPrompt(null)
      dismiss()
    }
  }

  const onMemberPage = MEMBER_PATHS.some(path => pathname === path || pathname.startsWith(`${path}/`))
  const inConversation = /^\/messages\/[^/]+/.test(pathname)
  if (!visible || !onMemberPage || inConversation) return null

  return (
    <aside aria-label='Installer Joug sur ce téléphone' className='fixed inset-x-3 bottom-20 z-50 rounded-2xl border border-[#d6bc87]/40 bg-[#121318] p-4 text-[#f1eee8] shadow-2xl lg:hidden'>
      <button type='button' onClick={dismiss} aria-label='Ne plus proposer' className='absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-full text-white/60'>
        <X className='h-5 w-5' />
      </button>
      <p className='pr-10 font-bold'>Joug sur votre écran d’accueil</p>
      {isIphone ? (
        <p className='mt-1 text-sm leading-6 text-white/75'>
          Dans Safari, touchez <Share aria-label='Partager' className='inline h-4 w-4 align-text-bottom text-[#d6bc87]' /> puis
          « Sur l’écran d’accueil ». Joug s’ouvrira comme une application.
        </p>
      ) : (
        <>
          <p className='mt-1 text-sm leading-6 text-white/75'>Ouvrez Joug en un geste, comme une application.</p>
          <button type='button' onClick={install} disabled={!prompt} className='mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#d6bc87] px-5 text-sm font-bold text-[#121318] disabled:opacity-50'>
            <Download className='h-4 w-4' /> Installer
          </button>
        </>
      )}
    </aside>
  )
}
