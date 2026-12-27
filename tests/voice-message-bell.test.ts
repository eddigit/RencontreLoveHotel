import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { query, session } = vi.hoisted(() => ({ query: vi.fn(), session: vi.fn() }))
vi.mock('@/lib/db', () => ({ sql: { query } }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('next-auth/next', () => ({ getServerSession: session }))

import { GET } from '@/app/api/notifications/pulse/route'
import { isAuthenticatedApiPath } from '@/lib/route-access'

const read = (path: string) => readFileSync(path, 'utf8')

describe('Message vocal et cloche', () => {
  beforeEach(() => { query.mockReset(); session.mockReset() })

  it('garde la notification d’un vocal non lue tant qu’il n’est pas écouté', () => {
    expect(read('lib/member-message-service.ts')).toContain('metadata: { voice_message_id: newMessage.id }')
    expect(read('app/actions.ts')).toContain("AND metadata->>'voice_message_id' IS NULL")
    expect(read('app/messages/[id]/page.tsx')).toContain('onPlayCapture={handleMediaPlay}')
  })

  it('ne marque écouté que pour le membre connecté', () => {
    const action = read('app/actions.ts').split('markVoiceMessageNotificationAsRead')[1]
    expect(action).toContain('WHERE user_id = ${currentUser.id}')
  })

  it('donne le signal de la cloche au seul membre connecté', async () => {
    session.mockResolvedValue(null)
    expect((await GET()).status).toBe(401)
    expect(query).not.toHaveBeenCalled()
    session.mockResolvedValue({ user: { id: 'moi' } })
    query.mockResolvedValue([{ pulse: '1|2' }])
    const response = await GET()
    expect(await response.json()).toEqual({ pulse: '1|2' })
    expect(query.mock.calls[0][1]).toEqual(['moi'])
    expect(isAuthenticatedApiPath('/api/notifications/pulse')).toBe(true)
  })
})
