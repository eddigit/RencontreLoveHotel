import { describe, expect, it } from 'vitest'
import {
  commitStamp,
  formatDeploymentDate,
  getDeploymentLabel
} from '../lib/deployment-info'

describe('deployment footer information', () => {
  it('formats deployment date in French Paris time', () => {
    expect(formatDeploymentDate('2026-06-10T10:38:04.925Z')).toBe(
      '10/06/2026 12:38'
    )
  })

  it('builds the footer deployment label', () => {
    expect(
      getDeploymentLabel({
        version: '0.1.0',
        buildNumber: 42,
        deploymentDate: '2026-06-10T10:38:04.925Z'
      })
    ).toBe('Déploiement : 10/06/2026 12:38 · build 42')
  })
})

describe('loaded revision in the footer', () => {
  it('uses the commit time in Paris across midnight and daylight saving time', () => {
    expect(commitStamp('abcdef012345', '2026-12-21T20:49:53Z')).toEqual({
      shortSha: 'abcdef0', date: '2026-12-21T20:49:53Z', parisTime: '21/12/2026 21:49'
    })
    expect(commitStamp('abcdef012345', '2026-06-10T22:38:04Z')?.parisTime).toBe('11/06/2026 00:38')
  })

  it('never pretends an unknown commit date is the current time', () => {
    expect(commitStamp('local', '')).toBeNull()
    expect(commitStamp('abcdef012345', 'invalid')?.date).toBeNull()
    expect(commitStamp('abcdef012345')?.parisTime).toBeNull()
  })
})
