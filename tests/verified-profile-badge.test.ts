import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { VerifiedProfileBadge } from '@/components/verified-profile-badge'
import { verifiedPhotoPredicateSql } from '@/lib/photo-verification-badge'

describe('public photo verification mark', () => {
  it('only renders for a positive server decision, describing what was checked', () => {
    const badge = (verified?: boolean) => renderToStaticMarkup(createElement(VerifiedProfileBadge, { verified }))
    expect(badge()).toBe('')
    expect(badge(false)).toBe('')
    expect(badge(true)).toContain('aria-label="Profil vérifié"')
    expect(badge(true)).toContain('Photo et pseudo vérifiés')
  })

  it.each([
    ['member', 'u', 'up'], ['other', 'other_user', 'other_profile'],
    ['visitor', 'visitor', 'visitor_profile'], ['first', 'u1', 'up1'], ['second', 'u2', 'up2']
  ] as const)('checks the right member and visible identity for %s', (source, user, profile) => {
    const check = verifiedPhotoPredicateSql(source)
    expect(check).toContain(`verification.user_id = ${user}.id AND verification.status = 'approved'`)
    expect(check).toContain(`verification.pseudonym_snapshot = trim(${user}.name)`)
    expect(check).toContain(`${profile}.display_profile IS TRUE`)
    expect(check).toContain(`lower(${profile}.gender)`)
    expect(check).toContain(`NOT COALESCE(${user}.is_banned, FALSE)`)
    expect(check).not.toContain('evidence_')
  })
})
