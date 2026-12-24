import type React from 'react'
import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import './themes.css'
import './premium.css'
import { Providers } from '@/components/providers'
import PwaUpdateNotification from '@/components/PwaUpdateNotification'
import { SiteShell } from '@/components/site-shell'
import { MemberPhotoGuard } from '@/components/member-photo-guard'
import { JougRenameAnnouncement } from '@/components/joug-rename-announcement'
import { iphoneStartupImages } from '@/lib/pwa-splash'
import { InstallAppBanner } from '@/components/install-app-banner'
import { PublicAnalytics } from '@/components/public-analytics'
import { MoodWelcomeGate } from '@/components/mood-welcome-gate'
import { IncidentReporter } from '@/components/incident-reporter'
import { PushInviteBanner } from '@/components/push-invite-banner'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
  metadataBase: new URL('https://rencontrelovehotel.com'),
  referrer: 'origin',
  applicationName: 'Joug Rencontre',
  appleWebApp: { capable: true, title: 'Joug', statusBarStyle: 'default', startupImage: iphoneStartupImages },
  icons: {
    icon: [
      { url: '/favicon.ico?v=masque', sizes: '16x16 24x24 32x32 48x48 64x64 128x128', type: 'image/x-icon' },
      { url: '/icons/joug-monogram.svg?v=masque', sizes: 'any', type: 'image/svg+xml' }
    ],
    apple: [{ url: '/icons/joug-180.png?v=masque', sizes: '180x180', type: 'image/png' }]
  },
  title: 'Joug',
  description:
    'Rencontres libertines entre adultes à Paris. En solo ou en couple, découvrez la communauté, les Love Rooms et les idées de sorties pour un premier rendez-vous.'
}

export const viewport: Viewport = {
  viewportFit: 'cover',
  // iOS 26.1+ no longer lets a web app draw under the status bar; the bar takes this colour instead.
  themeColor: '#101115'
}

export default function RootLayout ({
  children
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang='fr' suppressHydrationWarning>
      <body
        className={`${inter.className} bg-[#0d0e11] text-[#f1eee8]`}
        suppressHydrationWarning
      >
        <IncidentReporter />
        <Providers>
          <SiteShell>{children}</SiteShell>
          <PwaUpdateNotification />
          <PublicAnalytics />
          <MemberPhotoGuard />
          <JougRenameAnnouncement />
          <InstallAppBanner />
          <MoodWelcomeGate />
          <PushInviteBanner />
        </Providers>
      </body>
    </html>
  )
}
