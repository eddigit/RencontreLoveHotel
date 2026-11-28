import { execFileSync } from 'child_process'
import { readFileSync } from 'fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const requireCurrentUserMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/db', () => ({ sql: { query: vi.fn() } }))
vi.mock('@/lib/server-auth', () => ({ requireCurrentUser: requireCurrentUserMock }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { getMyMoods, saveMyMoods } from '@/actions/member-mood-actions'
import { sql } from '@/lib/db'
import { MEMBER_MOODS, normalizeMoods } from '@/lib/member-moods'
import { isProtectedPagePath } from '@/lib/route-access'
import { SITE_THEMES, themeColor } from '@/lib/site-themes'

const query = sql.query as any
const MEMBER = '11111111-1111-4111-8111-111111111111'

beforeEach(() => {
  query.mockReset()
  requireCurrentUserMock.mockReset()
  requireCurrentUserMock.mockResolvedValue({ id: MEMBER, role: 'user' })
})

describe('member moods', () => {
  it('offers exactly the four moods, each with a label, a line and a picture', () => {
    expect(MEMBER_MOODS.map(mood => mood.id)).toEqual(['durable', 'soiree', 'discret', 'libertin'])
    for (const mood of MEMBER_MOODS) {
      expect(mood.label.length).toBeGreaterThan(3)
      expect(mood.line.length).toBeGreaterThan(10)
      expect(() => readFileSync(`public${mood.image}`)).not.toThrow()
    }
  })

  it('keeps known moods only, once each, in display order', () => {
    expect(normalizeMoods(['libertin', 'durable', 'libertin', 'autre', 4])).toEqual(['durable', 'libertin'])
    expect(normalizeMoods('durable')).toEqual([])
    expect(normalizeMoods(undefined)).toEqual([])
  })

  it('refuses to read or save without a signed-in member', async () => {
    requireCurrentUserMock.mockRejectedValue(new Error('Authentification requise'))
    await expect(getMyMoods()).rejects.toThrow('Authentification')
    await expect(saveMyMoods(['durable'])).rejects.toThrow('Authentification')
    expect(query).not.toHaveBeenCalled()
  })

  it('reads only the signed-in member and reports whether they have answered', async () => {
    query
      .mockResolvedValueOnce([{ present: true }])
      .mockResolvedValueOnce([{ moods: ['soiree', 'inconnu'], moods_chosen_at: null }])
    const result = await getMyMoods()
    expect(query.mock.calls[1][1]).toEqual([MEMBER])
    expect(result).toEqual({ moods: ['soiree'], answered: false })
  })

  it('saves the cleaned list on the signed-in member only; an empty choice still counts as an answer', async () => {
    query.mockResolvedValue([])
    const result = await saveMyMoods(['libertin', 'pirate'])
    const [updateSql, params] = query.mock.calls.at(-1)
    expect(updateSql).toContain('WHERE id = $1')
    expect(updateSql).toContain('moods_chosen_at = CURRENT_TIMESTAMP')
    expect(params).toEqual([MEMBER, ['libertin']])
    expect(result).toEqual({ moods: ['libertin'], answered: true })
    expect((await saveMyMoods([])).answered).toBe(true)
  })

  it('shows the welcome screen to members only, once, from their circle', () => {
    expect(isProtectedPagePath('/humeurs')).toBe(true)
    const gate = readFileSync('components/mood-welcome-gate.tsx', 'utf8')
    expect(gate).toContain("pathname !== '/discover'")
    expect(gate).toContain('!current.answered')
    expect(readFileSync('app/layout.tsx', 'utf8')).toContain('<MoodWelcomeGate />')
    const page = readFileSync('app/humeurs/page.tsx', 'utf8')
    expect(page).toContain('Un site selon vos humeurs')
    expect(page).toContain('Sans jugement')
    expect(page).toContain('Je choisirai plus tard')
  })

  it('lets a member change moods and appearance from the profile', () => {
    const profile = readFileSync('app/profile/page.tsx', 'utf8')
    expect(profile).toContain('<ProfileMoodsCard />')
    expect(profile).toContain('<AppearancePicker />')
  })
})

describe('site appearances', () => {
  it('keeps Nuit as the default and adds Ivoire and Blanc', () => {
    expect(SITE_THEMES.map(theme => theme.label)).toEqual(['Nuit', 'Ivoire', 'Blanc'])
    expect(themeColor(undefined)).toBe('#0d0e11')
    expect(themeColor('ivoire')).toBe('#f1e9d8')
    const providers = readFileSync('components/providers.tsx', 'utf8')
    expect(providers).toContain('defaultTheme="dark"')
    expect(providers).toContain('themes={[...SITE_THEME_IDS]}')
  })

  it('never restyles the Nuit theme: every generated rule is scoped to Ivoire or Blanc', () => {
    const css = readFileSync('app/themes.css', 'utf8')
    const selectors = css.split('\n').filter(line => /\{/.test(line) && !line.startsWith('@media') && !line.startsWith('/*') && line.trim() !== ') {')
    expect(selectors.length).toBeGreaterThan(250)
    for (const line of selectors) expect(line.trim()).toMatch(/^html(\.ivoire|\.blanc|:is\(\.ivoire, \.blanc\))/)
  })

  it('has an up-to-date generated theme sheet', () => {
    expect(() => execFileSync('node', ['scripts/build-light-themes.mjs', '--check'], { stdio: 'pipe' })).not.toThrow()
  })
})

describe('site-wide finish', () => {
  const css = readFileSync('app/premium.css', 'utf8')

  it('is loaded after the themes and honours reduced motion, focus and touch size', () => {
    const layout = readFileSync('app/layout.tsx', 'utf8')
    expect(layout.indexOf("import './premium.css'")).toBeGreaterThan(layout.indexOf("import './themes.css'"))
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
    expect(css).toContain(':focus-visible')
    expect(css).toContain('min-height: 44px')
    expect(css).toContain(':active:not(:disabled)')
  })

  it('gives shared buttons a 44px touch size on phones', () => {
    const button = readFileSync('components/ui/button.tsx', 'utf8')
    expect(button.match(/\[@media\(pointer:coarse\)\]:min-h-11/g)?.length).toBe(2)
    expect(button).toContain('[@media(pointer:coarse)]:h-11')
  })

  it('uses icons, not text glyphs, for the remove and confirmed marks', () => {
    expect(readFileSync('components/UserPhotosManager.tsx', 'utf8')).not.toContain('✕')
    expect(readFileSync('app/events/[id]/EventDetailPage.tsx', 'utf8')).not.toContain('✓ Vous')
  })
})
