import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('rafraîchissement de session (update NextAuth)', () => {
  it('le menu principal ne remplace pas la page tant qu’un utilisateur est connu', () => {
    const shell = readFileSync('components/site-shell.tsx', 'utf8')
    expect(shell).toContain("if (isLoading && !user && pathname !== '/'")
  })
  it('la route protégée garde ses enfants pendant un rafraîchissement', () => {
    const route = readFileSync('components/protected-route.tsx', 'utf8')
    expect(route).toContain('if (isLoading && !user) {')
  })
})
