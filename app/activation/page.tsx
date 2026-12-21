import { AuthPageShell } from '@/components/auth-page-shell'
import { ActivationForm } from './form'

export const metadata = { title: 'Activer mon compte · Joug', robots: { index: false, follow: false }, referrer: 'no-referrer' as const }

export default function ActivationPage() {
  return <AuthPageShell backHref='/login' backLabel='Connexion'><ActivationForm /></AuthPageShell>
}
