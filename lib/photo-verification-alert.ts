import nodemailer from 'nodemailer'
import { memberMailFrom } from '@/lib/email-sender'
import { OPERATIONAL_CONTACT_EMAIL } from '@/lib/operational-contact'

// No identifier, name, profile, image or evidence link leaves the review queue.
export async function sendPhotoVerificationAlert(test=false) {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_SECURE }=process.env
  if(!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS) throw new Error('Messagerie indisponible')
  const base=process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_BASE_URL || 'https://rencontrelovehotel.com'
  const queue=new URL('/admin/verifications-photo',base).href
  const transport=nodemailer.createTransport({
    host:SMTP_HOST,port:Number(SMTP_PORT),secure:SMTP_SECURE==='true',
    auth:{user:SMTP_USER,pass:SMTP_PASS},
    connectionTimeout:4500,greetingTimeout:4500,socketTimeout:7000
  })
  const line=test?'Ceci est un essai du circuit d’alerte. Aucune demande n’a été créée.':
    'Une nouvelle demande de vérification photo est en attente. Un membre peut avoir besoin de votre validation pour accéder aux directs.'
  const result=await transport.sendMail({
    from:memberMailFrom(),to:OPERATIONAL_CONTACT_EMAIL,
    subject:test?'Joug · Test de l’alerte de vérification photo':'Joug · Nouvelle vérification photo à examiner',
    text:line+'\n\nOuvrir la file privée\n'+queue,
    html:`<p>${line}</p><p><a href="${queue}">Ouvrir la file privée des vérifications</a></p>`
  })
  if(!result.accepted?.length) throw new Error('Alerte non acceptée')
}

// Only retry explicit temporary SMTP rejections or a failed connection.
// An ambiguous timeout after handing the message over may already have sent it.
export async function alertPhotoQueue() {
  try {
    await sendPhotoVerificationAlert()
  } catch(error) {
    const {responseCode,code}=error as {responseCode?:number,code?:string}
    if((responseCode && responseCode>=400 && responseCode<500) || code==='ECONNECTION' || code==='EDNS'){
      await new Promise(resolve=>setTimeout(resolve,1000))
      try { await sendPhotoVerificationAlert();return } catch {}
    }
    console.error('Joug — envoi de l’alerte de vérification photo impossible.')
  }
}
