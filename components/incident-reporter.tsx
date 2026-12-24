'use client'

import { useEffect } from 'react'
import { reportClientIncident } from '@/lib/report-client-error'

const CLICKS = 4
const WINDOW_MS = 6_000
const SETTLE_MS = 1_500
/** Only a known verb is sent: a button label may contain a member's name. */
const VERBS = /^(accepter|refuser|envoyer|enregistrer|valider|publier|demander|supprimer|confirmer|ajouter|modifier|continuer|se connecter|signaler|bloquer|activer|participer|rejoindre)\b/i

/** Catches browser errors, and buttons clicked again and again while nothing changes around them. */
export function IncidentReporter () {
  useEffect(() => {
    const onError = (event: ErrorEvent) => reportClientIncident({ type: 'error', name: event.error?.name || 'Error', message: event.message })
    const onRejection = (event: PromiseRejectionEvent) => reportClientIncident({
      type: 'rejection',
      name: event.reason?.name || 'Promesse rejetée',
      message: event.reason instanceof Error ? event.reason.message : ''
    })

    let series: { button: Element; url: string; times: number[]; changed: boolean; observer: MutationObserver; timer?: number } | null = null
    const stop = () => {
      if (!series) return
      series.observer.disconnect()
      window.clearTimeout(series.timer)
      series = null
    }
    const onClick = (event: MouseEvent) => {
      const button = (event.target as Element | null)?.closest?.('button, [role=button], input[type=submit]')
      if (!button) return
      if (!series || series.button !== button || series.url !== location.href) {
        stop()
        // The visible answer to an action appears in its card, its dialog or as an announced message.
        const area = button.closest('form, article, section, dialog, [role=dialog], main') || document.body
        const current = { button, url: location.href, times: [] as number[], changed: false, observer: new MutationObserver(() => { current.changed = true }) }
        current.observer.observe(area, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled', 'aria-pressed', 'aria-expanded', 'aria-checked', 'src', 'open'] })
        series = current
      }
      const current = series
      const now = Date.now()
      current.times = [...current.times.filter(time => now - time < WINDOW_MS), now]
      window.clearTimeout(current.timer)
      current.timer = window.setTimeout(() => {
        const ignored = current.times.length >= CLICKS && !current.changed && current.url === location.href && button.isConnected
        if (ignored) reportClientIncident({ type: 'silent-click', message: button.textContent?.trim().match(VERBS)?.[0].toLowerCase() || 'bouton' })
        if (series === current) stop()
      }, SETTLE_MS)
    }

    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    document.addEventListener('click', onClick, true)
    return () => {
      stop()
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
      document.removeEventListener('click', onClick, true)
    }
  }, [])

  return null
}
