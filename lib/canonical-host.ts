/** Addresses members still type or have bookmarked. */
export const FORMER_HOSTS = new Set(['rencontrelovehotel.com', 'www.rencontrelovehotel.com'])
export const JOUG_HOST = 'jougrencontre.com'
export const FORMER_ADDRESS_MARKER = 'rencontrelovehotel'

/**
 * Where a request made on a former address must go, or null when it stays.
 * Nothing moves until CANONICAL_HOST names the new domain. Only page reads are
 * moved, so a form or API call in flight is never replayed elsewhere.
 */
export function formerAddressRedirect (input: {
  host: string | null
  method: string
  pathname: string
  search: string
  canonicalHost?: string | null
}): string | null {
  const canonicalHost = (input.canonicalHost || '').trim().toLowerCase()
  const host = (input.host || '').split(':')[0].toLowerCase()
  if (!canonicalHost || !FORMER_HOSTS.has(host) || FORMER_HOSTS.has(canonicalHost)) return null
  if (!/^[a-z0-9.-]+$/.test(canonicalHost)) return null
  if (input.method !== 'GET' && input.method !== 'HEAD') return null
  if (input.pathname.startsWith('/api/')) return null

  const target = new URL(`https://${canonicalHost}${input.pathname}${input.search}`)
  target.searchParams.set('depuis', FORMER_ADDRESS_MARKER)
  return target.toString()
}

/** OAuth state belongs to the host that will receive Google's callback. */
export function authenticationPageRedirect(host: string | null, method: string, pathname: string, search: string, authUrl?: string): string | null {
  if (!authUrl || !['GET', 'HEAD'].includes(method) || !['/login', '/register'].includes(pathname)) return null
  const domains = new Set([...FORMER_HOSTS, JOUG_HOST, 'www.' + JOUG_HOST])
  if (!domains.has((host || '').toLowerCase())) return null
  let origin: URL
  try {
    origin = new URL(authUrl)
  } catch {
    return null
  }
  if (origin.protocol !== 'https:' || !domains.has(origin.host) || origin.host === host?.toLowerCase()) return null
  return origin.origin + pathname + search
}
