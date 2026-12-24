import type { Instrumentation } from 'next'
import { recordIncident } from '@/lib/incidents'
import { reportIncident } from '@/lib/report-incident'
import { sendToIncidentSink, setIncidentSink } from '@/utils/logger'

export function registerIncidents () {
  setIncidentSink((message, meta) => reportIncident({
    kind: message.startsWith('Database') ? 'database' : 'server',
    title: [message, meta?.errorName, meta?.errorCode ? 'code ' + meta.errorCode : ''].filter(Boolean).join(' · '),
    route: String(meta?.operation || meta?.route || ''),
    severity: 'P2'
  }))

  // Many routes catch their failure and only print it. Count those too, without their details.
  const original = console.error
  console.error = (...args: unknown[]) => {
    original(...args)
    const [label, failure] = args
    // "⨯" lines are printed by Next.js itself: onRequestError already records them. Node.js notices are not failures.
    if (typeof label !== 'string' || /⨯|Warning:|INVALID_CALLBACK_URL|Server Action|Server Reference/.test(label)) return
    const error = failure as { name?: string; code?: string } | undefined
    sendToIncidentSink(label.slice(0, 160), { errorName: error?.name, errorCode: error?.code })
  }
}

export const recordRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const failure = error as Error & { code?: string; digest?: string }
  // Next.js uses these to navigate; a bot posting an unknown action is not a failure of Joug.
  if (/^(NEXT_REDIRECT|NEXT_NOT_FOUND|NEXT_HTTP_ERROR)/.test(failure?.digest || '')) return
  if (/Server Action|Server Reference/.test(failure?.message || '')) return
  await recordIncident({
    kind: 'server',
    // Unexpected failures are urgent; a refusal written by our own code is only counted.
    severity: failure?.code || (failure?.name && failure.name !== 'Error') ? 'P2' : 'P3',
    // A coded error (database, network) may quote a member's text: its name and code are enough.
    title: `${failure?.name || 'Error'} · ${failure?.code ? 'code ' + failure.code : failure?.message || ''}`,
    route: context.routePath || request.path,
    test: failure?.name === 'SupervisionProbe'
  })
}
