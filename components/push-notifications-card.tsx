'use client'

import { useCallback, useEffect, useState } from 'react'
import { Bell, BellOff } from 'lucide-react'
import { pushDeviceKind } from '@/lib/push-device'
import { ownsPushSubscription, deletePushSubscription, getPushPublicKey, savePushSubscription, sendTestPush } from '@/actions/push-subscription-actions'
import { isInstalledApp } from '@/lib/installed-app'

export type PushState = 'loading' | 'unsupported' | 'install-first' | 'unavailable' | 'off' | 'on' | 'blocked'

function urlBase64ToUint8Array (value: string) {
  const padding = '='.repeat((4 - (value.length % 4)) % 4)
  const raw = window.atob((value + padding).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, char => char.charCodeAt(0))
}

/** State and actions for this device's notifications. */
export function usePushNotifications () {
  const [state, setState] = useState<PushState>('loading')
  const [publicKey, setPublicKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    const iphone = /iPhone|iPad|iPod/i.test(navigator.userAgent)
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      setState(iphone && !isInstalledApp() ? 'install-first' : 'unsupported')
      return
    }
    const key = await getPushPublicKey().catch(() => null)
    setPublicKey(key)
    if (!key) { setState('unavailable'); return }
    if (Notification.permission === 'denied') { setState('blocked'); return }
    const registration = await navigator.serviceWorker.getRegistration()
    const existing = await registration?.pushManager.getSubscription()
    setState(existing && Notification.permission === 'granted' && await ownsPushSubscription(existing.endpoint) ? 'on' : 'off')
  }, [])

  useEffect(() => { refresh().catch(() => setState('unavailable')) }, [refresh])

  /** Must run straight from a tap: iOS only shows the permission prompt after a user gesture. */
  async function enable (expectedUserId?: string) {
    if (!publicKey) return
    setBusy(true)
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') { setState(permission === 'denied' ? 'blocked' : 'off'); return }
      const registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Service indisponible')), 10000))
      ])
      const subscription = await registration.pushManager.getSubscription() ||
        await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) })
      await savePushSubscription({ ...subscription.toJSON(), expectedUserId, deviceKind: pushDeviceKind(navigator.userAgent, navigator.maxTouchPoints) })
      setState('on')
      return true
    } catch {
      setState('off')
    } finally {
      setBusy(false)
    }
  }

  async function disable () {
    setBusy(true)
    try {
      const registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Service indisponible')), 10000))
      ])
      const subscription = await registration.pushManager.getSubscription()
      if (subscription) {
        await deletePushSubscription(subscription.endpoint)
        await subscription.unsubscribe()
      }
      setState('off')
    } finally {
      setBusy(false)
    }
  }

  return { state, busy, enable, disable }
}

/** Profile card: turn this device's notifications on or off. */
export function PushNotificationsCard () {
  const { state, busy, enable, disable } = usePushNotifications()
  const [test, setTest] = useState<'idle' | 'sending' | 'sent' | 'none'>('idle')
  async function sendTest () {
    setTest('sending')
    const result = await sendTestPush().catch(() => ({ sent: 0 }))
    setTest(result.sent > 0 ? 'sent' : 'none')
  }

  return (
    <div className='rounded-2xl border border-[#3b3b38] bg-[#1a1c21] p-5'>
      <h3 className='flex items-center gap-2 font-black'><Bell aria-hidden className='h-4 w-4 text-[#e3bf80]' /> Notifications</h3>
      <p className='mt-2 text-sm leading-6 text-[#d7cfbf]'>
        Une alerte discrète sur ce téléphone : « Vous avez un nouveau message », sans nom ni contenu.
      </p>
      <div className='mt-4' role='status'>
        {state === 'loading' && <p className='text-sm text-[#d7cfbf]'>Vérification…</p>}
        {state === 'install-first' && <p className='text-sm text-[#d7cfbf]'>Sur iPhone, installez d’abord Joug sur l’écran d’accueil (Partager, puis « Sur l’écran d’accueil »), puis activez-les depuis l’application.</p>}
        {state === 'unsupported' && <p className='text-sm text-[#d7cfbf]'>Ce navigateur ne permet pas les notifications.</p>}
        {state === 'unavailable' && <p className='text-sm text-[#d7cfbf]'>Les notifications seront bientôt disponibles.</p>}
        {state === 'blocked' && <p className='text-sm text-[#d7cfbf]'>Les notifications sont refusées pour Joug. Réactivez-les dans les réglages du téléphone : Réglages, puis Notifications, puis Joug.</p>}
        {state === 'off' && (
          <button type='button' onClick={() => enable()} disabled={busy} className='flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#d6bc87] px-4 text-sm font-black text-black disabled:opacity-60'>
            <Bell aria-hidden className='h-4 w-4' /> {busy ? 'Activation…' : 'Activer sur ce téléphone'}
          </button>
        )}
        {state === 'on' && (
          <div className='grid gap-2'>
            <p className='text-sm font-semibold text-[#94ffc9]'>Activées sur cet appareil.</p>
            <button type='button' onClick={sendTest} disabled={test === 'sending'} className='flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#d6bc87] px-4 text-sm font-black text-black disabled:opacity-60'>
              <Bell aria-hidden className='h-4 w-4' /> {test === 'sending' ? 'Envoi…' : 'M’envoyer une notification de test'}
            </button>
            {test === 'sent' ? <p className='text-xs text-[#d7cfbf]'>Envoyée. Verrouillez le téléphone : elle arrive en quelques secondes.</p> : null}
            {test === 'none' ? <p className='text-xs text-[#ffb3b2]'>Aucun appareil n’a pu être joint. Coupez puis réactivez les notifications, et réessayez.</p> : null}
            <button type='button' onClick={disable} disabled={busy} className='flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-semibold text-white/80 disabled:opacity-60'>
              <BellOff aria-hidden className='h-4 w-4' /> Couper sur cet appareil
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
