import { describe, expect, it } from 'vitest'
import { isStaleDeploymentError } from '@/lib/stale-deployment'

describe('isStaleDeploymentError', () => {
  it('detects Next.js stale server action errors', () => {
    expect(isStaleDeploymentError(new Error('An unexpected response was received from the server.'))).toBe(true)
    expect(isStaleDeploymentError(new Error('Failed to find Server Action "abc". This request might be from an older or newer deployment.'))).toBe(true)
  })
  it('ignores other errors', () => {
    expect(isStaleDeploymentError(new Error('Session utilisateur indisponible.'))).toBe(false)
    expect(isStaleDeploymentError(undefined)).toBe(false)
  })
})
