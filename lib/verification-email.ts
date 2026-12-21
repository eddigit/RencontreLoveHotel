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
