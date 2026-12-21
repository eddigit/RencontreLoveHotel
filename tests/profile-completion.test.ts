import { describe, expect, it } from 'vitest'
import { calculateProfileCompletion, feelingStatement, profileInterests, profileSteps, suggestVerification } from '@/lib/profile-completion'

describe('profile completion', () => {
  it('scores useful matching information and returns the next actions', () => {
    const result = calculateProfileCompletion({
      name: 'Camille',
      avatar: '/camille.jpg',
      age: 34,
      location: 'Paris',
      bio: '',
      interests: [],
      photoCount: 1,
      hasDatingPreference: false,
      hasMeetingIntent: false
    })

    expect(result.score).toBeGreaterThan(0)
    expect(result.score).toBeLessThan(100)
    expect(result.nextActions).toContain('Ajouter une bio')
    expect(result.nextActions).toContain('Choisir des centres d’intérêt')
  })

  it('caps a complete profile at one hundred percent', () => {
    const result = calculateProfileCompletion({
      name: 'Camille', avatar: '/camille.jpg', age: 34, location: 'Paris',
      status: 'couple', orientation: 'bisexual', gender: 'couple_mf',
      bio: 'Un profil suffisamment détaillé pour organiser une vraie rencontre.',
      interests: ['Jacuzzi', 'Dîner'], photoCount: 3,
      hasDatingPreference: true, hasMeetingIntent: true
    })
    expect(result.score).toBe(100)
    expect(result.nextActions).toEqual([])
  })
})

describe('guided profile completion', () => {
  it('associates each missing item with its own destination, including the two matching groups', () => {
    const { missing, nextActions } = calculateProfileCompletion({})
    expect(missing).toHaveLength(12)
    expect(nextActions).toEqual(missing.map(key => profileSteps[key].label))
    expect(missing.filter(key => profileSteps[key].tab === 'photos')).toEqual(['gallery'])
    expect(missing.filter(key => profileSteps[key].tab === 'preferences')).toEqual(['preferences', 'intentions'])
    expect(calculateProfileCompletion({ gender: 'male' }).missing).not.toContain('gender')
    expect(calculateProfileCompletion({ bio: feelingStatement }).missing).not.toContain('intentions')
  })

  it('does not count empty or unreadable historical interests', () => {
    expect(profileInterests('broken')).toEqual([])
    expect(profileInterests('["", " ", 4, "Danse"]')).toEqual(['Danse'])
    expect(profileInterests(['Musique'])).toEqual(['Musique'])
  })

  it('suggests a private verification only when complete and eligible for a new request', () => {
    expect(suggestVerification(['gallery'], null)).toBe(false)
    for (const status of [null, 'removed', 'expired', 'rejected']) expect(suggestVerification([], status)).toBe(true)
    for (const status of ['pending', 'approved', 'unknown']) expect(suggestVerification([], status)).toBe(false)
  })
})

it('validates age using the birthday when present and the declared age otherwise', () => {
  expect(calculateProfileCompletion({ birthday: '2000-01-01', age: 17 }).missing).not.toContain('age')
  expect(calculateProfileCompletion({ birthday: 'not-a-date', age: 30 }).missing).toContain('age')
  expect(calculateProfileCompletion({ age: 17 }).missing).toContain('age')
  expect(calculateProfileCompletion({ age: 18 }).missing).not.toContain('age')
})
