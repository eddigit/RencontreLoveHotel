import { FORMER_HOSTS, JOUG_HOST } from '@/lib/canonical-host'
import nodemailer from 'nodemailer'
import { memberMailFrom } from '@/lib/email-sender'
import { canSendEmailForPurpose } from '@/lib/email-policy'

type VerificationEmailInput = {
  email: string
  token: string
}

function getBaseUrl() {
  return (
    process.env.NEXT_PUBLIC_BASE_URL ||
    process.env.NEXTAUTH_URL ||
    'https://rencontrelovehotel.com'
  ).replace(/\/$/, '')
}

function verificationTransport() {
  const decision = canSendEmailForPurpose({
    purpose: 'verification',
    requestedByUser: true
  })
  if (!decision.allowed) {
    throw new Error('Envoi de vérification non autorisé.')
  }

  const requiredConfiguration = [
    process.env.SMTP_HOST,
    process.env.SMTP_PORT,
    process.env.SMTP_USER,
    process.env.SMTP_PASS
  ]
  if (requiredConfiguration.some(value => !value)) {
    throw new Error('Configuration SMTP incomplète.')
  }

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT),
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  })
}

export async function sendVerificationEmail({
  email,
  token
}: VerificationEmailInput): Promise<void> {
  const verificationLink = `${getBaseUrl()}/verify-email?token=${encodeURIComponent(token)}`
  const transporter = verificationTransport()
  await transporter.sendMail({
    from: memberMailFrom(),
    to: email,
    subject: 'Vérifiez votre adresse email — Joug',
    html: `
      <p>Bienvenue sur Joug.</p>
      <p>Confirmez votre adresse email pour activer votre compte :</p>
      <p><a href="${verificationLink}">Vérifier mon adresse email</a></p>
      <p>Ce lien personnel expire dans une heure et ne peut être utilisé qu’une fois.</p>
      <p>Si vous n’êtes pas à l’origine de cette inscription, ignorez ce message.</p>
    `
  })
}

export async function sendEmailChangeCode(email: string, code: string): Promise<void> {
  await verificationTransport().sendMail({
    from: memberMailFrom(),
    to: email,
    subject: 'Confirmez votre nouvelle adresse e-mail — Joug',
    text: [
      'Saisissez ce code dans votre profil Joug pour confirmer le changement d’adresse.',
      code,
      'Ce code est valable 15 minutes. Ne le communiquez à personne.',
      'Si vous n’avez pas demandé ce changement, ignorez ce message. Aucune adresse ne sera modifiée.'
    ].join('\n\n')
  })
}

export async function sendModeratorActivation(email: string, token: string) {
  const origin = new URL(process.env.NEXTAUTH_URL || getBaseUrl())
  if (origin.protocol !== 'https:' || !new Set([...FORMER_HOSTS, JOUG_HOST, 'www.' + JOUG_HOST]).has(origin.host)) {
    throw new Error('Domaine Joug non confirmé.')
  }
  const link = new URL('/activation', 'https://' + JOUG_HOST)
  link.hash = new URLSearchParams({ invitation: token }).toString()
  const message = await verificationTransport().sendMail({
    from: memberMailFrom(), to: email, subject: 'Votre accès à Joug',
    text: [
      'Bonjour,', 'Bienvenue dans l’équipe Joug !',
      'Merci d’avoir accepté de rejoindre l’équipe de modération. Pour finaliser la création de votre compte, cliquez sur le lien ci-dessous. Choisissez votre pseudo et votre mot de passe, puis confirmez votre majorité et acceptez les règles de Joug.',
      link.href,
      'Une fois connecté, ouvrez « Modération » dans le menu. Vous pourrez aussi utiliser ce même compte comme membre.',
      'Ce lien personnel est valable 24 heures et utilisable une seule fois. Ne le transférez pas.',
      'Si vous n’attendiez pas cette invitation, ignorez ce message.',
      'L’équipe Joug'
    ].join('\n\n'),
    html: `<div style="font:16px/1.6 Arial,sans-serif;max-width:520px;margin:auto;color:#241927">
      <h2>Bienvenue dans l’équipe Joug !</h2>
      <p>Merci d’avoir accepté de rejoindre l’équipe de modération.</p>
      <p>Pour finaliser la création de votre compte, cliquez sur le bouton ci-dessous. Choisissez votre pseudo et votre mot de passe, puis confirmez votre majorité et acceptez les règles de Joug.</p>
      <p><a style="display:inline-block;background:#291b2e;color:white;padding:12px 22px;border-radius:12px;text-decoration:none" href="${link.href}">Activer mon compte</a></p>
      <p>Une fois connecté, ouvrez « Modération » dans le menu. Vous pourrez aussi utiliser ce même compte comme membre.</p>
      <p>Ce lien personnel est valable <strong>24 heures</strong> et utilisable une seule fois. Ne le transférez pas.</p>
      <p>Si vous n’attendiez pas cette invitation, ignorez ce message.</p>
      <p>L’équipe Joug</p></div>`
  })
  if (message.accepted.length !== 1 || message.rejected.length) throw new Error('Invitation refusée.')
}
