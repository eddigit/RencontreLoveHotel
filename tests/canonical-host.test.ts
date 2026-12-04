import { describe, expect, it } from 'vitest'
import { authenticationPageRedirect, formerAddressRedirect } from '@/lib/canonical-host'

const page = { host: 'rencontrelovehotel.com', method: 'GET', pathname: '/events', search: '?tab=reserve' }

describe('redirect from the former address', () => {
  it('does nothing until the new domain is configured', () => {
    expect(formerAddressRedirect({ ...page, canonicalHost: undefined })).toBeNull()
    expect(formerAddressRedirect({ ...page, canonicalHost: '' })).toBeNull()
    expect(formerAddressRedirect({ ...page, canonicalHost: 'rencontrelovehotel.com' })).toBeNull()
  })

  it('sends page reads to the same page on the new domain, marked as redirected', () => {
    expect(formerAddressRedirect({ ...page, canonicalHost: 'exemple-joug.test' }))
      .toBe('https://exemple-joug.test/events?tab=reserve&depuis=rencontrelovehotel')
    expect(formerAddressRedirect({ ...page, host: 'www.rencontrelovehotel.com:443', canonicalHost: 'exemple-joug.test' }))
      .toContain('https://exemple-joug.test/events')
  })

  it('leaves the new domain, form submissions and API calls alone', () => {
    expect(formerAddressRedirect({ ...page, host: 'exemple-joug.test', canonicalHost: 'exemple-joug.test' })).toBeNull()
    expect(formerAddressRedirect({ ...page, method: 'POST', canonicalHost: 'exemple-joug.test' })).toBeNull()
    expect(formerAddressRedirect({ ...page, pathname: '/api/messages', canonicalHost: 'exemple-joug.test' })).toBeNull()
    expect(formerAddressRedirect({ ...page, canonicalHost: 'evil.test/path' })).toBeNull()
  })
})

describe('first Google sign-in across production domains', () => {
  const origin = 'https://rencontrelovehotel.com'
  it.each(['/login', '/register'])('starts %s on the OAuth callback host and retains the query', path => {
    expect(authenticationPageRedirect('jougrencontre.com', 'GET', path, '?parrain=example', origin)).toBe(origin + path + '?parrain=example')
    expect(authenticationPageRedirect('rencontrelovehotel.com', 'GET', path, '', origin)).toBeNull()
  })
  it('leaves previews, posts and unrelated pages alone', () => {
    expect(authenticationPageRedirect('preview.test', 'GET', '/login', '', origin)).toBeNull()
    expect(authenticationPageRedirect('jougrencontre.com', 'POST', '/login', '', origin)).toBeNull()
    expect(authenticationPageRedirect('jougrencontre.com', 'GET', '/discover', '', origin)).toBeNull()
  })
})
