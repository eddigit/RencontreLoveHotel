import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { coverThemes, parseCover, readCover, type Cover } from '@/lib/profile-cover'
import { saveProfileCover } from '@/actions/profile-cover'

const mocks = vi.hoisted(() => ({ user: vi.fn(), sql: vi.fn(), safety: vi.fn(), invalidate: vi.fn() }))
vi.mock('@/lib/server-auth', () => ({ requireCurrentUser: mocks.user }))
vi.mock('@/lib/db', () => ({ sql: mocks.sql }))
vi.mock('@/lib/content-safety-service', () => ({ enforceMemberContent: mocks.safety }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.invalidate }))

const input: Cover = {theme:'libertine',accent:'champagne',phrase:'Et si on prolongeait la soirée à quatre ?'}

describe('member profile covers', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.user.mockResolvedValue({id:'owner'})
    mocks.sql.mockResolvedValue([{id:'profile'}])
  })
  it('uses the dedicated Joug panorama without guessing preferences or fabricating a quote', () => {
    expect(readCover({})).toEqual({theme:'joug',accent:'champagne',phrase:''})
    expect(coverThemes.joug.image).toBe('/couvertures/joug.webp')
    expect(Object.keys(coverThemes)).toHaveLength(5)
    for (const [theme, item] of Object.entries(coverThemes)) {
      expect(readFileSync('public' + item.image).toString('ascii', 8, 12)).toBe('WEBP')
      for (const phrase of item.ideas) expect(parseCover({...input,theme,phrase})).toEqual({...input,theme,phrase})
    }
  })
  it('uses a panoramic full-width photograph instead of filling the sides with a blurred duplicate', async () => {
    const { width, height } = await sharp('public' + coverThemes.joug.image).metadata()
    expect(width).toBeGreaterThanOrEqual(3 * height)
    const css = readFileSync('components/member-profile-view.module.css', 'utf8')
    expect(css).not.toContain('/soiree-masquee.webp')
    expect(css).not.toMatch(/\[data-cover=joug\][^{}]*\{[^}]*(mask-image|width:\s*auto|blur\()/)
  })
  it('opens the same cover editor in settings and from the avatar without navigating to the public profile', () => {
    const account = readFileSync('app/profile/page.tsx', 'utf8')
    const editor = readFileSync('components/UserProfileEditor.tsx', 'utf8')
    expect(account).toContain('<ProfileCoverSettings initial={readCover(profile)}')
    expect(account).not.toContain('/profile/${dbUser.id}#couverture')
    expect(editor).toContain("href='#couverture'")
  })
  it.each(['https://example.test/portrait.jpg','__proto__','toString','',null,4])('refuses arbitrary cover and color values %s', async invalid => {
    expect(parseCover({...input,theme:invalid})).toBeNull()
    expect(parseCover({...input,accent:invalid})).toBeNull()
    expect(mocks.sql).not.toHaveBeenCalled()
  })
  it('counts normalized characters, including non-BMP characters, at both boundaries', () => {
    for(const n of [14,15,80,81]) expect(Boolean(parseCover({...input,phrase:'🌙'.repeat(n)}))).toBe(n===15||n===80)
    expect(parseCover({...input,phrase:'    Une\n    envie   '})).toBeNull()
    expect(parseCover({...input,phrase:'  Une   envie\tde voyage   '})?.phrase).toBe('Une envie de voyage')
  })
  it('only writes to the authenticated profile, moderates and invalidates both views', async () => {
    const payload={...input,userId:'someone-else',relationship_intents:['classic']}
    expect(await saveProfileCover(payload)).toEqual({cover:input})
    expect(mocks.safety).toHaveBeenCalledWith({actorUserId:'owner',surface:'profile',content:input.phrase})
    const [query,...values]=mocks.sql.mock.calls[0]
    expect(query.join('')).toMatch(/UPDATE user_profiles[\s\S]*WHERE user_id =/)
    expect(query.join('')).not.toMatch(/intents|preferences|bio|avatar|age\s*=/)
    expect(values).toEqual(['libertine','champagne',input.phrase,'owner','owner'])
    expect(mocks.invalidate.mock.calls).toEqual([['/profile'],['/profile/owner']])
  })
  it('removes the public phrase when cleared', async () => {
    await saveProfileCover({...input,phrase:'  '})
    expect(mocks.sql.mock.calls[0][3]).toBeNull()
  })
  it('does not save or publish a rejected phrase',async()=>{
    mocks.safety.mockRejectedValueOnce(new Error('blocked'))
    await expect(saveProfileCover(input)).rejects.toThrow('blocked')
    expect(mocks.sql).not.toHaveBeenCalled()
    expect(mocks.invalidate).not.toHaveBeenCalled()
  })
  it('rejects unauthenticated writes and invalid inputs',async()=>{
    mocks.user.mockRejectedValueOnce(new Error('auth'))
    await expect(saveProfileCover(input)).rejects.toThrow('auth')
    expect(await saveProfileCover({...input,phrase:'trop court'})).toHaveProperty('error')
    expect(mocks.sql).not.toHaveBeenCalled()
  })
})
