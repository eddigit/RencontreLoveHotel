'use server'

import { requireAdmin } from '@/lib/server-auth'
import { rateLimit } from '@/lib/rate-limit'
import { sendPhotoVerificationAlert } from '@/lib/photo-verification-alert'

export async function testPhotoAlert() {
  const admin = await requireAdmin()
  if (!rateLimit('photo-alert-test-'+admin.id,1,60000).success) return 'Patientez une minute avant un nouvel essai.'
  try {
    await sendPhotoVerificationAlert(true)
    return 'Le serveur de messagerie a accepté le mail de test.'
  } catch {
    return 'Envoi du mail de test impossible. Vérifiez la messagerie.'
  }
}
