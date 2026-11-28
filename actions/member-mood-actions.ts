'use server'

import { revalidatePath } from 'next/cache'
import { sql } from '@/lib/db'
import { normalizeMoods, type MemberMoodId } from '@/lib/member-moods'
import { ensureMemberMoodsSchema } from '@/lib/member-moods-store'
import { requireCurrentUser } from '@/lib/server-auth'

export type MyMoods = {
  moods: MemberMoodId[]
  /** False until the member has answered the welcome screen once. */
  answered: boolean
}

/** The signed-in member's own moods. Nobody else's are read here. */
export async function getMyMoods (): Promise<MyMoods> {
  const user = await requireCurrentUser()
  await ensureMemberMoodsSchema()
  const rows = await sql.query<Array<{ moods: string[] | null; moods_chosen_at: string | null }>>(
    'SELECT moods, moods_chosen_at FROM users WHERE id = $1',
    [user.id]
  )
  return { moods: normalizeMoods(rows[0]?.moods), answered: Boolean(rows[0]?.moods_chosen_at) }
}

/** Replaces the signed-in member's moods. An empty list is a valid answer. */
export async function saveMyMoods (input: unknown): Promise<MyMoods> {
  const user = await requireCurrentUser()
  const moods = normalizeMoods(input)
  await ensureMemberMoodsSchema()
  await sql.query(
    'UPDATE users SET moods = $2::text[], moods_chosen_at = CURRENT_TIMESTAMP WHERE id = $1',
    [user.id, moods]
  )
  revalidatePath('/profile')
  return { moods, answered: true }
}
