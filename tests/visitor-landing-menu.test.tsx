import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('visitor landing menu', () => {
  const source = readFileSync('components/visitor-landing-header.tsx', 'utf8')

  it('names the meetings page « Rencontres » and offers the same links on phones and computers', () => {
    expect(source).toContain("{ href: '/rencontres', label: 'Rencontres' }")
    expect(source.match(/landingLinks\.map/g)).toHaveLength(2)
    expect(source).toMatch(/lg:hidden' aria-label='Navigation accueil mobile'/)
  })
})
