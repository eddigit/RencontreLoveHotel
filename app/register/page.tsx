'use client'

import type React from 'react'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle
} from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { User, Mail, Lock, Eye, EyeOff } from 'lucide-react'
import Link from 'next/link'
import { Checkbox } from '@/components/ui/checkbox'
import { useRouter, useSearchParams } from 'next/navigation'
import { signIn } from 'next-auth/react'
import { registerUser } from '@/app/actions'
import { AuthPageShell } from '@/components/auth-page-shell'
import { isStaleDeploymentError, reloadForNewVersion } from '@/lib/stale-deployment'
import { LEGAL_POLICY_VERSIONS } from '@/lib/legal-policy'
import { shouldShowOAuthProviders } from '@/lib/oauth-visibility'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'

type EmailChoices = {
  news: boolean
  activity: boolean
  push: boolean
}

type RegistrationPath = 'password' | 'google'

export default function RegisterPage () {
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false)
  const [isEmailChoicesOpen, setIsEmailChoicesOpen] = useState(false)
  const [pendingRegistrationPath, setPendingRegistrationPath] = useState<RegistrationPath | null>(null)
  const [emailChoices, setEmailChoices] = useState({ newsOptIn: false, activityOptIn: false, push: false })
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    adult: false,
    agreeTerms: false,
    antiSolicitation: false
  })

  const router = useRouter()
  const searchParams = useSearchParams()
  const referralToken = searchParams.get('parrain')
  const showOAuthProviders = shouldShowOAuthProviders(
    process.env.NEXT_PUBLIC_ENABLE_OAUTH
  )

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target
    setFormData({
      ...formData,
      [name]: type === 'checkbox' ? checked : value
    })
  }

  const registerWithPassword = async (choices: EmailChoices) => {
    setIsSubmitting(true)
    try {
      // Enregistrer l'utilisateur dans la base de données
      const result = await registerUser(
        formData.email,
        formData.password,
        formData.name,
        {
          adult: formData.adult,
          terms: formData.agreeTerms,
          antiSolicitation: formData.antiSolicitation,
          versions: LEGAL_POLICY_VERSIONS,
          emailChoices: choices
        },
        referralToken
      )

      if (result.success) {
        router.push(
          '/verify-email-pending?email=' + encodeURIComponent(formData.email)
        )
      } else {
        setError(result.error || "L'inscription n'a pas pu être finalisée.")
      }
    } catch (error) {
      console.error("Erreur lors de l'inscription:", error)
      if (isStaleDeploymentError(error)) {
        setError('Une nouvelle version du site vient d’être installée. La page se recharge : vos informations seront à ressaisir une dernière fois.')
        if (reloadForNewVersion()) return
      }
      setError('Une erreur est survenue. Réessayez dans quelques instants.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (isSubmitting || isGoogleSubmitting || !formData.adult || !formData.agreeTerms || !formData.antiSolicitation) return
    setPendingRegistrationPath('password')
    setIsEmailChoicesOpen(true)
  }

  const handleEmailChoicesChange = (choice: keyof typeof emailChoices, checked: boolean) => {
    setEmailChoices(current => ({ ...current, [choice]: checked }))
  }

  const handleEmailChoicesClose = (open: boolean) => {
    setIsEmailChoicesOpen(open)
    if (!open) {
      setPendingRegistrationPath(null)
      setEmailChoices({ newsOptIn: false, activityOptIn: false, push: false })
    }
  }

  const continueWithGoogle = async (choices: EmailChoices) => {
    setError('')
    setIsGoogleSubmitting(true)
    try {
      const response = await fetch('/api/auth/prepare-google-registration', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adult: formData.adult,
          terms: formData.agreeTerms,
          antiSolicitation: formData.antiSolicitation,
          versions: LEGAL_POLICY_VERSIONS,
          emailChoices: choices,
          referralToken
        })
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        setError(result.error || "L'inscription Google n'a pas pu être préparée.")
        return
      }
      await signIn('google', { callbackUrl: '/discover' })
    } catch {
      setError("L'inscription Google n'a pas pu être préparée.")
    } finally {
      setIsGoogleSubmitting(false)
    }
  }

  const finishRegistration = async (accept: boolean) => {
    if (isSubmitting || isGoogleSubmitting || !pendingRegistrationPath) return
    const choices = {
      news: accept && emailChoices.newsOptIn,
      activity: accept && emailChoices.activityOptIn,
      push: accept && emailChoices.push
    }
    handleEmailChoicesClose(false)
    if (pendingRegistrationPath === 'password') await registerWithPassword(choices)
    else await continueWithGoogle(choices)
  }

  const handleGoogleRegistration = () => {
    setError('')
    if (!formData.adult || !formData.agreeTerms || !formData.antiSolicitation) {
      setError('Confirmez votre majorité et acceptez les règles obligatoires avant de continuer avec Google.')
      return
    }

    setEmailChoices({ newsOptIn: false, activityOptIn: false, push: false })
    setPendingRegistrationPath('google')
    setIsEmailChoicesOpen(true)
  }

  return (
    <AuthPageShell>
            <Card className='border-white/10 bg-[#130d18]/92 shadow-2xl shadow-black/35 backdrop-blur-xl'>
              <CardHeader className='space-y-1'>
                <CardTitle className='text-2xl font-bold text-center'>
                  Créer un compte
                </CardTitle>
                <CardDescription className='text-center'>
                  {referralToken ? 'Vous avez suivi un lien de parrainage. Créez gratuitement votre compte pour rejoindre le cercle.' : 'Rejoignez le cercle : l’inscription est libre. Le parrainage est facultatif et recommandé, jamais obligatoire.'}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className='space-y-4'>
                  <div className='space-y-2'>
                    <Label htmlFor='name'>Nom complet</Label>
                    <div className='relative'>
                      <User className='absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground' />
                      <Input
                        id='name'
                        name='name'
                        autoComplete='name'
                        placeholder='John Doe'
                        className='pl-10'
                        value={formData.name}
                        onChange={handleChange}
                        required
                      />
                    </div>
                  </div>
                  <div className='space-y-2'>
                    <Label htmlFor='email'>Email</Label>
                    <div className='relative'>
                      <Mail className='absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground' />
                      <Input
                        id='email'
                        name='email'
                        type='email'
                        autoComplete='email'
                        placeholder='exemple@email.com'
                        className='pl-10'
                        value={formData.email}
                        onChange={handleChange}
                        required
                      />
                    </div>
                  </div>
                  <div className='space-y-2'>
                    <Label htmlFor='password'>Mot de passe</Label>
                    <div className='relative'>
                      <Lock className='absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground' />
                      <Input
                        id='password'
                        name='password'
                        type={showPassword ? 'text' : 'password'}
                        minLength={8}
                        autoComplete='new-password'
                        placeholder='••••••••'
                        className='pl-10'
                        value={formData.password}
                        onChange={handleChange}
                        required
                      />
                      <button
                        type='button'
                        onClick={() => setShowPassword(!showPassword)}
                        className='absolute right-3 top-1/2 transform -translate-y-1/2 text-muted-foreground hover:text-foreground'
                        aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                        aria-pressed={showPassword}
                      >
                        {showPassword ? (
                          <EyeOff className='h-4 w-4' />
                        ) : (
                          <Eye className='h-4 w-4' />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className='rounded-xl border border-[#d6bc87]/20 bg-graphite p-4 text-sm leading-6'>
                    <strong>Aucune prestation sexuelle rémunérée.</strong>{' '}
                    Joug est une communauté adulte encadrée par des adhérents-modérateurs.
                    <Link href='/community-safety' className='ml-1 text-primary hover:underline'>Lire la charte</Link>
                  </div>
                  <div className='flex items-start space-x-2'>
                    <Checkbox
                      id='adult'
                      checked={formData.adult}
                      onCheckedChange={checked => setFormData({ ...formData, adult: checked === true })}
                    />
                    <label htmlFor='adult' className='text-sm leading-5'>Je certifie avoir au moins 18 ans.</label>
                  </div>
                  <div className='flex items-start space-x-2'>
                    <Checkbox
                      id='terms'
                      name='agreeTerms'
                      checked={formData.agreeTerms}
                      onCheckedChange={checked =>
                        setFormData({
                          ...formData,
                          agreeTerms: checked as boolean
                        })
                      }
                    />
                    <label
                      htmlFor='terms'
                      className='text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70'
                    >
                      J&apos;accepte les{' '}
                      <Link
                        href='/terms'
                        className='text-primary hover:underline'
                      >
                        conditions d&apos;utilisation
                      </Link>{' '}
                      et la{' '}
                      <Link
                        href='/privacy'
                        className='text-primary hover:underline'
                      >
                        politique de confidentialité
                      </Link>
                    </label>
                  </div>
                  <div className='flex items-start space-x-2'>
                    <Checkbox
                      id='antiSolicitation'
                      checked={formData.antiSolicitation}
                      onCheckedChange={checked => setFormData({ ...formData, antiSolicitation: checked === true })}
                    />
                    <label htmlFor='antiSolicitation' className='text-sm leading-5'>
                      J’accepte l’interdiction de toute sollicitation sexuelle contre argent, cadeau, service ou avantage.
                    </label>
                  </div>
                  <Button
                    type='submit'
                    className='w-full h-11'
                    disabled={isSubmitting || isGoogleSubmitting || !formData.adult || !formData.agreeTerms || !formData.antiSolicitation}
                  >
                    {isSubmitting ? 'Inscription en cours...' : "S'inscrire"}
                  </Button>
                  {error && (
                    <div
                      role='alert'
                      className='rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-100'
                    >
                      {error}
                    </div>
                  )}
                </form>

                {showOAuthProviders && (
                  <>
                    <div className='relative my-6'>
                      <div className='absolute inset-0 flex items-center'>
                        <div className='w-full border-t border-white/10' />
                      </div>
                      <div className='relative flex justify-center text-xs uppercase'>
                        <span className='bg-[#130d18] px-2 text-muted-foreground'>
                          Ou continuer avec
                        </span>
                      </div>
                    </div>
                    <Button
                      type='button'
                      variant='outline'
                      className='h-11 w-full'
                      disabled={
                        isGoogleSubmitting || isSubmitting ||
                        !formData.adult ||
                        !formData.agreeTerms ||
                        !formData.antiSolicitation
                      }
                      onClick={handleGoogleRegistration}
                    >
                      <svg className='mr-2 h-4 w-4' viewBox='0 0 24 24' aria-hidden='true'>
                        <path d='M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z' fill='#4285F4' />
                        <path d='M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z' fill='#34A853' />
                        <path d='M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z' fill='#FBBC05' />
                        <path d='M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-3.71 6.16-4.53z' fill='#EA4335' />
                      </svg>
                      {isGoogleSubmitting ? 'Connexion à Google...' : 'Continuer avec Google'}
                    </Button>
                  </>
                )}

              </CardContent>
              <CardFooter className='flex flex-col space-y-2'>
                <div className='text-center text-sm text-muted-foreground'>
                  Vous avez déjà un compte?{' '}
                  <Link href='/login' className='text-primary hover:underline'>
                    Connectez-vous
                  </Link>
                </div>
              </CardFooter>
            </Card>
            <Dialog open={isEmailChoicesOpen} onOpenChange={handleEmailChoicesClose}>
              <DialogContent className='w-[calc(100%-2rem)] max-w-[460px] max-h-[90dvh] overflow-auto rounded-3xl sm:rounded-3xl border-[#d6bc87]/40 bg-[#15161a] text-white'>
                <DialogHeader className='space-y-3 text-left'>
                  <span className='text-xs font-semibold uppercase tracking-[.2em] text-[#d6bc87]'>Joug Rencontre</span>
                  <DialogTitle className='font-serif text-3xl font-normal text-white'>Restons en contact</DialogTitle>
                  <DialogDescription className='text-white/70'>
                    Choisissez les notifications que vous souhaitez recevoir. Tout est facultatif et modifiable depuis votre profil.
                  </DialogDescription>
                </DialogHeader>
                <div className='space-y-4 py-2'>
                  <div className='flex items-start gap-3'>
                    <Checkbox
                      id='registrationPushOptIn'
                      checked={emailChoices.push}
                      onCheckedChange={checked => handleEmailChoicesChange('push', checked === true)}
                    />
                    <label htmlFor='registrationPushOptIn' className='text-sm leading-5'>
                      Notifications sur cet appareil
                      <span className='block text-xs text-white/60'>L’activation sera à confirmer lors de votre première connexion.</span>
                    </label>
                  </div>
                  <div className='flex items-start gap-3'>
                    <Checkbox
                      id='registrationNewsOptIn'
                      checked={emailChoices.newsOptIn}
                      onCheckedChange={checked => handleEmailChoicesChange('newsOptIn', checked === true)}
                    />
                    <label htmlFor='registrationNewsOptIn' className='text-sm leading-5'>
                      Recevoir les actualités et les prochains rendez-vous du cercle par e-mail
                    </label>
                  </div>
                  <div className='flex items-start gap-3'>
                    <Checkbox
                      id='registrationActivityOptIn'
                      checked={emailChoices.activityOptIn}
                      onCheckedChange={checked => handleEmailChoicesChange('activityOptIn', checked === true)}
                    />
                    <label htmlFor='registrationActivityOptIn' className='text-sm leading-5'>
                      Recevoir les e-mails d’activité de mon compte (messages, demandes et événements)
                    </label>
                  </div>
                </div>
                <DialogFooter className='gap-2 sm:flex-col-reverse sm:space-x-0'>
                  <Button type='button' variant='ghost' className='w-full rounded-full border border-white/30 min-h-11' onClick={() => finishRegistration(false)}>
                    Continuer sans activer
                  </Button>
                  <Button type='button' className='w-full rounded-full bg-[#d6bc87] text-black hover:bg-[#ecd39d] min-h-11' onClick={() => finishRegistration(true)}>
                    Enregistrer et continuer
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
    </AuthPageShell>
  )
}
