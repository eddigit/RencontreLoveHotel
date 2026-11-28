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
    for (const icon of app.icons || []) expect(existsSync(`public${icon.src}`)).toBe(true)
  })

  it('ships one launch screen per iPhone size, each file present', () => {
    expect(iphoneStartupImages.length).toBeGreaterThanOrEqual(10)
    for (const image of iphoneStartupImages) {
      expect(existsSync(`public${image.url}`)).toBe(true)
      expect(image.media).toContain('-webkit-device-pixel-ratio')
    }
    const layout = readFileSync('app/layout.tsx', 'utf8')
    expect(layout).toContain('startupImage: iphoneStartupImages')
    expect(layout).toContain("statusBarStyle: 'black-translucent'")
    expect(layout).toContain("viewportFit: 'cover'")
    expect(layout).toContain("'apple-mobile-web-app-capable': 'yes'")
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

describe('Google sign-in from the installed app', () => {
  it('marks the return and tells the member to close the in-app browser', async () => {
    const { readFileSync } = await import('fs')
    const helper = readFileSync('lib/installed-app.ts', 'utf8')
    expect(helper).toContain("'(display-mode: standalone)'")
    expect(helper).toContain('/discover?${RETURN_TO_APP_PARAM}=${RETURN_TO_APP_VALUE}')
    expect(readFileSync('app/login/page.tsx', 'utf8')).toContain("signIn('google', { callbackUrl: googleCallbackUrl() })")
    const notice = readFileSync('components/return-to-app-notice.tsx', 'utf8')
    expect(notice).toContain('if (!isInstalledApp()) setOpen(true)')
    expect(notice).toContain('Touchez la croix en haut à gauche')
    expect(notice).toContain("window.location.assign('/discover')")
    expect(readFileSync('app/layout.tsx', 'utf8')).toContain('<ReturnToAppNotice />')
  })
})
