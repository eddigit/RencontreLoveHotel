import { readFileSync } from 'fs'
import { beforeEach, describe, expect, it } from 'vitest'
import { createNewsUnsubscribeToken, newsUnsubscribeUrl, verifyNewsUnsubscribeToken } from '@/lib/news-unsubscribe'
import { isPublicPath } from '@/lib/route-access'

const MEMBER = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'

beforeEach(() => { process.env.NEXTAUTH_SECRET = 'test-secret' })

describe('one-click news unsubscribe', () => {
  it('issues a link only the right member token opens', () => {
    const token = createNewsUnsubscribeToken(MEMBER)!
    expect(verifyNewsUnsubscribeToken(token)).toBe(MEMBER)
    expect(verifyNewsUnsubscribeToken(token.replace(MEMBER, OTHER))).toBeNull()
    expect(verifyNewsUnsubscribeToken(token + 'x')).toBeNull()
    expect(verifyNewsUnsubscribeToken('')).toBeNull()
    expect(createNewsUnsubscribeToken('not-an-id')).toBeNull()
    expect(newsUnsubscribeUrl(MEMBER, 'https://joug.test/')).toContain('https://joug.test/actualites/desinscription?t=')
  })

  it('is public, changes nothing until confirmed, and never deletes the account', () => {
    expect(isPublicPath('/actualites/desinscription')).toBe(true)
    const page = readFileSync('app/actualites/desinscription/page.tsx', 'utf8')
    expect(page).toContain("<form action={confirmUnsubscribe}")
    expect(page).toContain('applyEmailUnsubscribe(memberId, scope')
    expect(page).not.toMatch(/DELETE FROM/i)
  })

  it('asks partners to confirm too, so a mail scanner cannot opt them out', () => {
    const page = readFileSync('app/partenaires/ne-plus-contacter/page.tsx', 'utf8')
    expect(page).toContain('<form action={confirmOptOut}')
  })
})
