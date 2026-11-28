'use server'

import { requireAdmin } from '@/lib/server-auth'

export type AdminWebAudience = {
  /** 'missing_token' until VERCEL_ACCESS_TOKEN is set; 'unavailable' when Vercel does not answer. */
  status: 'ok' | 'missing_token' | 'unavailable'
  periodDays: number
  visitors: number | null
  pageviews: number | null
  topPages: Array<{ label: string; visitors: number; pageviews: number }>
  topSources: Array<{ label: string; visitors: number; pageviews: number }>
}

const API = 'https://api.vercel.com/v1/query/web-analytics/visits'
const PROJECT_ID = process.env.VERCEL_ANALYTICS_PROJECT_ID || 'prj_lGH3DRpqncqPQkCAgEPPF9bchiQ6'
const TEAM_ID = process.env.VERCEL_ANALYTICS_TEAM_ID || 'team_GHO9dPK2r5HnAAx68XC4tdsB'

function rows (data: unknown, key: string, emptyLabel: string) {
  return (Array.isArray(data) ? data : []).map(row => ({
    label: String(row?.[key] || emptyLabel),
    visitors: Number(row?.visitors || 0),
    pageviews: Number(row?.pageviews || 0)
  }))
}

/**
 * Anonymous traffic measured by Vercel Web Analytics (aggregated, cookieless),
 * read through Vercel's API so it shows next to the member statistics.
 */
export async function getAdminWebAudience (requestedPeriodDays: number = 30): Promise<AdminWebAudience> {
  await requireAdmin()

  const periodDays = [7, 30, 90].includes(requestedPeriodDays) ? requestedPeriodDays : 30
  const empty = { periodDays, visitors: null, pageviews: null, topPages: [], topSources: [] }
  const token = process.env.VERCEL_ACCESS_TOKEN
  if (!token) return { status: 'missing_token', ...empty }

  const until = new Date()
  const since = new Date(until.getTime() - periodDays * 24 * 60 * 60 * 1000)
  const base = new URLSearchParams({ projectId: PROJECT_ID, teamId: TEAM_ID, since: since.toISOString(), until: until.toISOString() })
  const read = async (path: string, extra: Record<string, string> = {}) => {
    const response = await fetch(`${API}/${path}?${new URLSearchParams({ ...Object.fromEntries(base), ...extra })}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store'
    })
    if (!response.ok) throw new Error(`Vercel Web Analytics ${response.status}`)
    return (await response.json()).data
  }

  try {
    const [totals, pages, sources] = await Promise.all([
      read('count'),
      read('aggregate', { by: 'requestPath', limit: '8' }),
      read('aggregate', { by: 'referrerHostname', limit: '6' })
    ])
    return {
      status: 'ok',
      periodDays,
      visitors: Number(totals?.visitors || 0),
      pageviews: Number(totals?.pageviews || 0),
      topPages: rows(pages, 'requestPath', 'Autres'),
      topSources: rows(sources, 'referrerHostname', 'Accès direct')
    }
  } catch (error) {
    console.error('Audience web indisponible:', error instanceof Error ? error.message : error)
    return { status: 'unavailable', ...empty }
  }
}
