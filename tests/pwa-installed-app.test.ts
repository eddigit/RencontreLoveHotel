import { existsSync, readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import manifest from '@/app/manifest'
import { iphoneStartupImages } from '@/lib/pwa-splash'

describe('installed application', () => {
  it('opens full screen on the member space with shortcuts', () => {
    const app = manifest()
    expect(app.display).toBe('standalone')
    expect(app.start_url).toBe('/discover?source=application')
    expect(app.scope).toBe('/')
    expect(app.shortcuts?.map(shortcut => shortcut.url)).toEqual(['/messages', '/discover', '/events'])
    const shortcuts = app.shortcuts?.flatMap(item => item.icons ?? []) ?? []
    for (const icon of [...(app.icons ?? []), ...shortcuts]) {
      const file = new URL(icon.src, 'https://joug.test').pathname
      const png = readFileSync(`public${file}`)
      expect(png.toString('ascii', 1, 4)).toBe('PNG')
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(icon.sizes)
    }
  })

  it('provides a scalable favicon and an ICO with real small and high-density frames', () => {
    const layout = readFileSync('app/layout.tsx', 'utf8')
    expect(layout).toContain('/icons/joug-monogram.svg')
    expect(layout).toContain('/favicon.ico')
    expect(readFileSync('public/icons/joug-monogram.svg', 'utf8')).toContain('viewBox=')
    const ico = readFileSync('public/favicon.ico')
    expect(ico.readUInt16LE(0)).toBe(0)
    expect(ico.readUInt16LE(2)).toBe(1)
    const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, index) => {
      const entry = 6 + index * 16
      const offset = ico.readUInt32LE(entry + 12)
      expect(ico.readUInt32LE(entry + 8) + offset).toBeLessThanOrEqual(ico.length)
      expect(ico.toString('ascii', offset + 1, offset + 4)).toBe('PNG')
      expect(ico.readUInt32BE(offset + 16)).toBe(ico[entry])
      expect(ico.readUInt32BE(offset + 20)).toBe(ico[entry])
      return ico[entry]
    })
    expect(sizes).toEqual(expect.arrayContaining([16, 32, 48, 64]))
  })

  it('ships one launch screen per iPhone size, each file present', () => {
    expect(iphoneStartupImages.length).toBeGreaterThanOrEqual(10)
    for (const image of iphoneStartupImages) {
      expect(existsSync(`public${image.url}`)).toBe(true)
      expect(image.media).toContain('-webkit-device-pixel-ratio')
    }
    const layout = readFileSync('app/layout.tsx', 'utf8')
    expect(layout).toContain('startupImage: iphoneStartupImages')
    expect(layout).toContain("statusBarStyle: 'default'")
    expect(layout).toContain("themeColor: '#101115'")
    expect(layout).toContain("viewportFit: 'cover'")
  })

  it('gives members a phone tab bar and an install invitation, away from conversations and administration', () => {
    const shell = readFileSync('components/site-shell.tsx', 'utf8')
    const tabs = readFileSync('components/mobile-tab-bar.tsx', 'utf8')
    const banner = readFileSync('components/install-app-banner.tsx', 'utf8')
    expect(shell).toContain('<MobileTabBar pathname={pathname} />')
    expect(shell).toContain("!pathname.startsWith('/admin')")
    for (const href of ['/discover', '/members', '/messages', '/events', '/profile']) expect(tabs).toContain(`href: '${href}'`)
    expect(tabs).toContain('lg:hidden')
    expect(readFileSync('app/layout.tsx', 'utf8')).toContain('<InstallAppBanner />')
    expect(banner).toContain('beforeinstallprompt')
    expect(banner).toContain('Sur l’écran d’accueil')
    expect(banner).toContain("display-mode: standalone")
  })
})

describe('Google sign-in', () => {
  it('keeps the Google button on the login and register pages, installed app included', async () => {
    const { readFileSync } = await import('fs')
    expect(readFileSync('app/login/page.tsx', 'utf8')).toContain("signIn('google', { callbackUrl: '/discover' })")
    expect(readFileSync('app/register/page.tsx', 'utf8')).toContain("signIn('google', { callbackUrl: '/discover' })")
    expect(readFileSync('app/login/page.tsx', 'utf8')).not.toContain('GoogleInSafariGuide')
  })
})
