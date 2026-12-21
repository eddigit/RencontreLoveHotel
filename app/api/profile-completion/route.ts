import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'
import { authOptions } from '@/lib/auth'
import { getMemberProfileCompletion } from '@/lib/member-profile-completion'

export async function GET() {
  const id = (await getServerSession(authOptions))?.user?.id
  const headers = { 'Cache-Control': 'private, no-store' }
  if (!id) return NextResponse.json({}, { status: 401, headers })

  const completion = await getMemberProfileCompletion(id)
  if (!completion) return NextResponse.json({}, { status: 404, headers })
  const { nextActions, missing, showVerification, score } = completion
  return NextResponse.json({ nextActions, missing, showVerification, score }, { headers })
}
