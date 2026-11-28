import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'

describe('Joug rename announcement', () => {
  const component = readFileSync('components/joug-rename-announcement.tsx', 'utf8')

  it('is mounted on every page and shown once per browser', () => {
    expect(readFileSync('app/layout.tsx', 'utf8')).toContain('<JougRenameAnnouncement />')
    expect(component).toContain("RENAME_SEEN_KEY = 'joug-rename-announcement-seen-v1'")
    expect(component).toContain('localStorage.setItem(RENAME_SEEN_KEY')
  })

  it('reappears for visitors redirected from the former address', () => {
    expect(component).toContain("RENAME_SOURCE_PARAM = 'depuis'")
    expect(component).toContain('cameFromFormerAddress || !seen')
  })

  it('names the change, the logo and the partnerships, and can be closed', () => {
    expect(component).toContain('<BrandLogo')
    expect(component).toContain('Love Hotel Rencontre devient Joug Rencontre')
    expect(component).toContain('restaurants, établissements et Love Rooms')
    expect(component).toContain("role='dialog'")
    expect(component).toContain("aria-label='Fermer'")
    expect(component).toContain("event.key === 'Escape'")
  })
})
