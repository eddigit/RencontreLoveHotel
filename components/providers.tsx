"use client"
import { ThemeProvider } from "@/components/theme-provider"
import { NotificationProvider } from "@/contexts/notification-context"
import { AuthProvider } from "@/contexts/auth-context"
import { SessionProvider } from "next-auth/react"
import { NoSSR } from "@/components/no-ssr"
import { PresenceHeartbeat } from "@/components/presence-heartbeat"
import { Toaster } from '@/components/ui/toaster'
import { SITE_THEME_IDS } from '@/lib/site-themes'

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <NoSSR fallback={<div className='auth-bootstrap-frame' aria-busy='true' aria-label='Initialisation de la session' />}>
      <ThemeProvider attribute="class" defaultTheme="dark" themes={[...SITE_THEME_IDS]} enableSystem={false} disableTransitionOnChange>
        <SessionProvider>
          <AuthProvider>
            <PresenceHeartbeat />
            <NotificationProvider>
              {children}
            </NotificationProvider>
            <Toaster />
          </AuthProvider>
        </SessionProvider>
      </ThemeProvider>
    </NoSSR>
  )
}
