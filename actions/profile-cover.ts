'use server'

import { revalidatePath } from 'next/cache'
import { requireCurrentUser } from '@/lib/server-auth'
import { sql } from '@/lib/db'
import { enforceMemberContent } from '@/lib/content-safety-service'
import { ContactSafetyError } from '@/lib/contact-safety-policy'
import { parseCover, type Cover } from '@/lib/profile-cover'

export async function saveProfileCover(input: Cover) {
  const user = await requireCurrentUser()
  const cover = parseCover(input)
  if (!cover) return { error: 'Choisissez une ambiance et une couleur proposées. La phrase est facultative et doit contenir 15 à 80 caractères.' }
  if (cover.phrase) {
    try {
      await enforceMemberContent({ actorUserId: user.id, surface: 'profile', content: cover.phrase })
    } catch (error) {
      if (error instanceof ContactSafetyError) return { error: error.message }
      throw error
    }
  }
  const [saved] = await sql`
    UPDATE user_profiles
    SET cover_theme = ${cover.theme}, cover_accent = ${cover.accent}, cover_phrase = ${cover.phrase || null}
    WHERE user_id = ${user.id}
      AND id = (SELECT id FROM user_profiles WHERE user_id = ${user.id}
                ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1)
    RETURNING id
  `
  if (!saved) return { error: 'Enregistrez d’abord votre profil pour pouvoir personnaliser la couverture.' }
  revalidatePath('/profile')
  revalidatePath('/profile/' + user.id)
  return { cover }
}
