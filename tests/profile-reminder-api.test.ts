import { describe, expect, it, vi } from 'vitest'

const { session, query } = vi.hoisted(() => ({ session: vi.fn(), query: vi.fn() }))
vi.mock('next-auth', () => ({ getServerSession: session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/db', () => ({ sql: query }))
import { GET } from '@/app/api/profile-completion/route'

const profile = {
  name: 'Camille', gender: 'female', status: 'single_female', orientation: 'bi',
  avatar: 'photo', location: 'Paris', age: 30, bio: 'Bonjour', interests: '["Musique"]',
  hasPhoto: true, hasMeetingIntent: true, hasDatingPreference: true, verificationStatus: null
}

describe('member profile reminder', () => {
  it('requires a session before querying member data', async () => {
    session.mockResolvedValueOnce(null)
    expect((await GET()).status).toBe(401)
    expect(query).not.toHaveBeenCalled()
  })

  it('returns only guidance for the signed-in member, never profile or verification data', async () => {
    session.mockResolvedValue({ user: { id: 'my-account' } })
    query.mockResolvedValueOnce([{ ...profile, location: null, hasPhoto: false, verificationStatus: 'rejected' }])
    const res = await GET()
    expect(query.mock.calls[0].slice(1)).toEqual(['my-account'])
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(await res.json()).toEqual({
      nextActions: ['Ajouter votre ville', 'Ajouter une photo à la galerie'],
      score: 83, missing: ['location', 'gallery'], showVerification: false
    })
    for (const status of [null, 'pending', 'approved']) {
      query.mockResolvedValueOnce([{ ...profile, verificationStatus: status }])
      expect(await (await GET()).json()).toEqual({ nextActions: [], score: 100, missing: [], showVerification: status === null })
    }
  })
})
