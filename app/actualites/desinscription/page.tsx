import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { applyEmailUnsubscribe } from '@/lib/email-consent'
import { isEmailUnsubscribeScope, verifyEmailUnsubscribeToken, type EmailUnsubscribeScope } from '@/lib/news-unsubscribe'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Vos e-mails · Joug',
  robots: { index: false, follow: false }
}

type SearchParams = Record<string, string | string[] | undefined>

/** Records the refusal only on the button press, so a mail scanner opening the link changes nothing. */
async function confirmUnsubscribe (formData: FormData) {
  'use server'
  const token = String(formData.get('t') || '')
  const scope = scopeOf(formData.get('s'))
  const memberId = verifyEmailUnsubscribeToken(token, scope)
  if (!memberId) redirect('/actualites/desinscription')
  await applyEmailUnsubscribe(memberId, scope, 'email_link')
  redirect(`/actualites/desinscription?t=${encodeURIComponent(token)}${scope === 'news' ? '' : `&s=${scope}`}&fait=1`)
}

function scopeOf (value: unknown): EmailUnsubscribeScope {
  return isEmailUnsubscribeScope(value) ? value : 'news'
}

const WORDING: Record<EmailUnsubscribeScope, { title: string; button: string; ask: string; done: string }> = {
  news: {
    title: 'Ne plus recevoir les actualités',
    button: 'Ne plus recevoir les actualités',
    ask: 'Confirmez pour ne plus recevoir les actualités par e-mail. Votre compte reste actif.',
    done: 'Vous ne recevrez plus les actualités par e-mail. Votre compte n’est pas modifié, et vous pouvez les réactiver à tout moment depuis votre profil.'
  },
  activity: {
    title: 'Ne plus recevoir les alertes',
    button: 'Ne plus recevoir les alertes',
    ask: 'Confirmez pour ne plus recevoir d’alertes par e-mail (messages, demandes, événements). Votre compte reste actif.',
    done: 'Vous ne recevrez plus d’alertes par e-mail. Votre compte n’est pas modifié, et vous pouvez les réactiver à tout moment depuis votre profil.'
  }
}

// Public link at the end of every news e-mail: the signed token identifies the member, no sign-in needed.
// It stops news e-mails only; the account and service e-mails are untouched.
export default async function NewsUnsubscribePage ({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams
  const token = typeof params.t === 'string' ? params.t : ''
  const scope = scopeOf(params.s)
  const wording = WORDING[scope]
  const valid = Boolean(verifyEmailUnsubscribeToken(token, scope))
  const done = valid && params.fait === '1'

  return (
    <div className='container mx-auto max-w-xl px-4 py-16 text-center'>
      <h1 className='mb-6 text-3xl font-bold'>
        {done ? 'C’est noté' : valid ? wording.title : 'Lien invalide'}
      </h1>
      {done ? (
        <p role='status' className='mb-8 text-lg leading-8'>
          {wording.done}
        </p>
      ) : valid ? (
        <form action={confirmUnsubscribe} className='mb-8 space-y-6'>
          <input type='hidden' name='t' value={token} />
          <input type='hidden' name='s' value={scope} />
          <p className='text-lg leading-8'>{wording.ask}</p>
          <button type='submit' className='inline-flex min-h-12 items-center justify-center rounded-xl bg-[#d6bc87] px-6 text-base font-black text-black'>
            {wording.button}
          </button>
        </form>
      ) : (
        <p role='alert' className='mb-8 text-lg leading-8'>
          Ce lien est incomplet ou n’est plus valable. Vous pouvez régler vos e-mails depuis votre profil,
          onglet « E-mails ».
        </p>
      )}
      <Link href='/' className='inline-flex min-h-11 items-center underline'>Retour à l’accueil</Link>
    </div>
  )
}
