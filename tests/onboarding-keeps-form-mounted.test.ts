import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('onboarding page', () => {
  it('ne démonte pas le formulaire pendant le rafraîchissement de session (envoi de photo)', () => {
    const source = readFileSync('app/onboarding/page.tsx', 'utf8')
    expect(source).toContain('if (isLoading && !user)')
    expect(source).not.toMatch(/if \(isLoading\) \{/)
  })
})
