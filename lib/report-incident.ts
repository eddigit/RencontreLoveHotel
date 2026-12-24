import { after } from 'next/server'
import { recordIncident, type IncidentInput } from '@/lib/incidents'

/** Records after the response, so the member never waits for supervision. */
export function reportIncident (input: IncidentInput) {
  try {
    after(() => recordIncident(input))
  } catch {
    void recordIncident(input)
  }
}
