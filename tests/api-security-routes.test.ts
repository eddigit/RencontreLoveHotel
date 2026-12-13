import { beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync } from 'fs'

const getServerSessionMock = vi.hoisted(() => vi.fn())
const acceptMatchRequestMock = vi.hoisted(() => vi.fn())
const findOrCreateConversationMock = vi.hoisted(() => vi.fn())
const notifyEventReservationAdminsMock = vi.hoisted(() => vi.fn())
const reserveEventSeatMock = vi.hoisted(() => vi.fn())
const sqlMock = vi.hoisted(() => vi.fn())
const executeQueryMock = vi.hoisted(() => vi.fn())
const logSecurityEventMock = vi.hoisted(() => vi.fn())
const blobPutMock = vi.hoisted(() => vi.fn())

vi.mock('next-auth/next', () => ({
  getServerSession: getServerSessionMock
}))

vi.mock('@/lib/auth', () => ({
  authOptions: {}
}))

vi.mock('@/actions/user-actions', () => ({
  acceptMatchRequest: acceptMatchRequestMock
}))

vi.mock('@/actions/conversation-actions', () => ({
  findOrCreateConversation: findOrCreateConversationMock
}))

vi.mock('@/lib/db', () => ({
  sql: sqlMock,
  executeQuery: executeQueryMock
}))

vi.mock('@/lib/event-reservation-notifications', () => ({
  notifyEventReservationAdmins: notifyEventReservationAdminsMock
}))

vi.mock('@/lib/event-participation', () => ({
  reserveEventSeat: reserveEventSeatMock
}))

vi.mock('@vercel/blob', () => ({
  put: blobPutMock
}))

vi.mock('@/utils/logger', () => ({
  logSecurityEvent: logSecurityEventMock
}))

function jsonPost(url: string, body: unknown) {
  return new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  }) as any
}

function photoPost(file: File, purpose?: 'avatar' | 'gallery') {
  const formData = new FormData()
  formData.set('photo', file)
  if (purpose) formData.set('purpose', purpose)
  return new Request('https://example.test/api/photos/upload', {
    method: 'POST',
    body: formData
  }) as any
}

function eventPhotoPost(file: File) {
  const formData = new FormData()
  formData.set('photo', file)
  return new Request('https://example.test/api/events/photos/upload', {
    method: 'POST',
    body: formData
  }) as any
}

describe('sensitive API routes', () => {
  beforeEach(() => {
    getServerSessionMock.mockReset()
    acceptMatchRequestMock.mockReset()
    findOrCreateConversationMock.mockReset()
    notifyEventReservationAdminsMock.mockReset()
    notifyEventReservationAdminsMock.mockResolvedValue({ success: true, emailSent: true })
    reserveEventSeatMock.mockReset()
    reserveEventSeatMock.mockResolvedValue('joined')
    sqlMock.mockReset()
    executeQueryMock.mockReset()
    logSecurityEventMock.mockReset()
    blobPutMock.mockReset()
  })

  it('blocks anonymous match acceptance before touching match data', async () => {
    getServerSessionMock.mockResolvedValue(null)
    acceptMatchRequestMock.mockResolvedValue({ success: true, conversationId: 'conversation-1' })

    const { POST } = await import('@/app/api/accept-match/route')
    const response = await POST(
      jsonPost('https://example.test/api/accept-match', {
        requesterId: 'requester-1',
        receiverId: 'receiver-1'
      })
    )

    expect(response.status).toBe(401)
    expect(acceptMatchRequestMock).not.toHaveBeenCalled()
    expect(findOrCreateConversationMock).not.toHaveBeenCalled()
  })

  it('prevents a logged-in user from accepting a match for another receiver', async () => {
    getServerSessionMock.mockResolvedValue({
      user: { id: 'receiver-1', role: 'user' }
    })
    acceptMatchRequestMock.mockResolvedValue({ success: true })
    findOrCreateConversationMock.mockResolvedValue('conversation-1')

    const { POST } = await import('@/app/api/accept-match/route')
    const response = await POST(
      jsonPost('https://example.test/api/accept-match', {
        requesterId: 'requester-1',
        receiverId: 'receiver-2'
      })
    )

    expect(response.status).toBe(403)
    expect(acceptMatchRequestMock).not.toHaveBeenCalled()
    expect(findOrCreateConversationMock).not.toHaveBeenCalled()
  })

  it('allows the receiver to accept a pending match and open the conversation', async () => {
    getServerSessionMock.mockResolvedValue({
      user: { id: 'receiver-1', role: 'user' }
    })
    acceptMatchRequestMock.mockResolvedValue({ success: true, conversationId: 'conversation-1' })

    const { POST } = await import('@/app/api/accept-match/route')
    const response = await POST(
      jsonPost('https://example.test/api/accept-match', {
        requesterId: 'requester-1',
        receiverId: 'receiver-1'
      })
    )
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(data).toEqual({ success: true, conversationId: 'conversation-1' })
    expect(acceptMatchRequestMock).toHaveBeenCalledWith(
      'requester-1',
      'receiver-1'
    )
    expect(findOrCreateConversationMock).not.toHaveBeenCalled()
  })

  it('blocks anonymous event participation before querying the database', async () => {
    getServerSessionMock.mockResolvedValue(null)

    const { POST } = await import('@/app/api/events/[id]/participate/route')
    const response = (await POST(
      jsonPost('https://example.test/api/events/event-1/participate', {
        action: 'join'
      }),
      { params: Promise.resolve({ id: 'event-1' }) }
    )) as Response

    expect(response.status).toBe(401)
    expect(sqlMock).not.toHaveBeenCalled()
  })

  it('prevents event participation for another user id', async () => {
    getServerSessionMock.mockResolvedValue({
      user: { id: 'user-1', role: 'user' }
    })

    const { POST } = await import('@/app/api/events/[id]/participate/route')
    const response = (await POST(
      jsonPost('https://example.test/api/events/event-1/participate', {
        userId: 'user-2',
        action: 'join'
      }),
      { params: Promise.resolve({ id: 'event-1' }) }
    )) as Response

    expect(response.status).toBe(403)
    expect(sqlMock).not.toHaveBeenCalled()
  })

  it('uses the connected user id when joining an event', async () => {
    getServerSessionMock.mockResolvedValue({
      user: { id: 'user-1', role: 'user' }
    })
    sqlMock
      .mockResolvedValueOnce([
        {
          id: 'event-1',
          max_participants: 3,
          event_date: new Date(Date.now() + 86_400_000).toISOString()
        }
      ])
      .mockResolvedValueOnce([{ id: 'user-1' }])

    const { POST } = await import('@/app/api/events/[id]/participate/route')
    const response = (await POST(
      jsonPost('https://example.test/api/events/event-1/participate', {
        action: 'join'
      }),
      { params: Promise.resolve({ id: 'event-1' }) }
    )) as Response
    expect(response.status).toBe(200)
    expect(reserveEventSeatMock).toHaveBeenCalledWith('event-1', 'user-1')
    expect(notifyEventReservationAdminsMock).toHaveBeenCalledWith({
      action: 'join',
      eventId: 'event-1',
      userId: 'user-1'
    })
  })

  it('rejects API event participation when the event is not published', async () => {
    getServerSessionMock.mockResolvedValue({
      user: { id: 'user-1', role: 'user' }
    })
    sqlMock.mockResolvedValueOnce([
      {
        id: 'event-1',
        max_participants: 3,
        event_date: new Date(Date.now() + 86_400_000).toISOString(),
        event_time: '21:00:00',
        publication_status: 'pending_review'
      }
    ])

    const { POST } = await import('@/app/api/events/[id]/participate/route')
    const response = (await POST(
      jsonPost('https://example.test/api/events/event-1/participate', {
        action: 'join'
      }),
      { params: Promise.resolve({ id: 'event-1' }) }
    )) as Response
    const data = await response.json()

    expect(response.status).toBe(409)
    expect(data.error).toBe('Événement non publié')
    expect(sqlMock).toHaveBeenCalledTimes(1)
    expect(notifyEventReservationAdminsMock).not.toHaveBeenCalled()
  })

  it('requires an admin session before updating verification tokens', async () => {
    getServerSessionMock.mockResolvedValue({
      user: { id: 'user-1', role: 'user' }
    })

    const { POST } = await import(
      '@/app/api/internal-update-verification-token/route'
    )
    const response = await POST(
      jsonPost(
        'https://example.test/api/internal-update-verification-token',
        {
          userId: 'target-user',
          token: 'token-value'
        }
      )
    )

    expect(response.status).toBe(403)
    expect(executeQueryMock).not.toHaveBeenCalled()
  })

  it('does not expose the test event creation API in the app router', () => {
    expect(existsSync('app/api/events/test/route.ts')).toBe(false)
    expect(existsSync('app/admin/create-test-events/page.tsx')).toBe(false)
    expect(existsSync('app/admin/create-single-test-event/page.tsx')).toBe(false)
    expect(existsSync('actions/create-test-event.ts')).toBe(false)
  })

  it('requires an admin session before duplicating an event', async () => {
    getServerSessionMock.mockResolvedValue({
      user: { id: 'user-1', role: 'user' }
    })

    const { POST } = await import(
      '@/app/api/admin/events/[id]/duplicate/route'
    )
    const response = await POST(
      jsonPost('https://example.test/api/admin/events/event-1/duplicate', {
        title: 'Nouvelle date'
      }),
      { params: Promise.resolve({ id: 'event-1' }) }
    )

    expect(response.status).toBe(403)
    expect(sqlMock).not.toHaveBeenCalled()
  })

  it('duplicates an event with separated event date and event time', async () => {
    getServerSessionMock.mockResolvedValue({
      user: { id: 'admin-1', role: 'admin' }
    })
    sqlMock
      .mockResolvedValueOnce([
        {
          id: 'event-1',
          title: 'Ancienne date',
          description: 'Description',
          image: null,
          event_date: '2026-07-10',
          event_time: '19:00:00',
          location: 'Love Hotel Pigalle',
          price: 0,
          max_participants: 4,
          category: 'jacuzzi',
          creator_id: 'admin-1',
          prix_personne_seule: 0,
          prix_couple: 0,
          payment_mode: 'sur_place',
          conditions: null
        }
      ])
      .mockResolvedValueOnce([{ id: 'event-copy' }])

    const { POST } = await import(
      '@/app/api/admin/events/[id]/duplicate/route'
    )
    const response = await POST(
      jsonPost('https://example.test/api/admin/events/event-1/duplicate', {
        date: '2026-07-12T22:15'
      }),
      { params: Promise.resolve({ id: 'event-1' }) }
    )
    const insertValues = sqlMock.mock.calls[1].slice(1)

    expect(response.status).toBe(200)
    expect(insertValues).toEqual(
      expect.arrayContaining(['2026-07-12', '22:15:00'])
    )
  })

  it('requires an admin session before reprogramming an event', async () => {
    getServerSessionMock.mockResolvedValue({
      user: { id: 'user-1', role: 'user' }
    })

    const { POST } = await import(
      '@/app/api/admin/events/[id]/reprogram/route'
    )
    const response = await POST(
      jsonPost('https://example.test/api/admin/events/event-1/reprogram', {
        date: new Date(Date.now() + 86_400_000).toISOString()
      }),
      { params: Promise.resolve({ id: 'event-1' }) }
    )

    expect(response.status).toBe(403)
    expect(sqlMock).not.toHaveBeenCalled()
  })

  it('reprograms an event with separated event date and event time', async () => {
    getServerSessionMock.mockResolvedValue({
      user: { id: 'admin-1', role: 'admin' }
    })
    sqlMock.mockResolvedValueOnce([{ id: 'event-1' }])

    const { POST } = await import(
      '@/app/api/admin/events/[id]/reprogram/route'
    )
    const response = await POST(
      jsonPost('https://example.test/api/admin/events/event-1/reprogram', {
        date: '2026-07-12T22:15'
      }),
      { params: Promise.resolve({ id: 'event-1' }) }
    )
    const updateValues = sqlMock.mock.calls[0].slice(1)

    expect(response.status).toBe(200)
    expect(updateValues).toEqual(
      expect.arrayContaining(['2026-07-12', '22:15:00'])
    )
  })

  it('requires an admin session before listing past admin events', async () => {
    getServerSessionMock.mockResolvedValue({
      user: { id: 'user-1', role: 'user' }
    })

    const { GET } = await import('@/app/api/admin/events/past/route')
    const response = await GET()

    expect(response.status).toBe(403)
    expect(sqlMock).not.toHaveBeenCalled()
  })

  it('rejects photo uploads with unsupported MIME types before storage', async () => {
    getServerSessionMock.mockResolvedValue({
      user: { id: 'user-1', role: 'user' }
    })

    const { POST } = await import('@/app/api/photos/upload/route')
    const response = await POST(
      photoPost(
        new File(['<svg><script>alert(1)</script></svg>'], 'avatar.svg', {
          type: 'image/svg+xml'
        })
      )
    )
    const data = await response.json()

    expect(response.status).toBe(400)
    expect(data.error).toContain('Format')
    expect(sqlMock).not.toHaveBeenCalled()
    expect(blobPutMock).not.toHaveBeenCalled()
  })

  it('rejects photo uploads when file bytes do not match the declared image type', async () => {
    getServerSessionMock.mockResolvedValue({
      user: { id: 'user-1', role: 'user' }
    })

    const { POST } = await import('@/app/api/photos/upload/route')
    const response = await POST(
      photoPost(new File(['not an image'], 'avatar.jpg', { type: 'image/jpeg' }))
    )
    const data = await response.json()

    expect(response.status).toBe(400)
    expect(data.error).toContain('invalide')
    expect(sqlMock).not.toHaveBeenCalled()
    expect(blobPutMock).not.toHaveBeenCalled()
  })

  it('stores valid photo uploads with a server-controlled extension', async () => {
    getServerSessionMock.mockResolvedValue({
      user: { id: 'user-1', role: 'user' }
    })
    sqlMock.mockResolvedValueOnce([{ count: '0' }]).mockResolvedValueOnce([{ id: 'photo-1' }])
    blobPutMock.mockResolvedValue({ url: 'https://blob.example/photo.png' })

    const { POST } = await import('@/app/api/photos/upload/route')
    const response = await POST(
      photoPost(
        new File(
          [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
          'profile.html',
          { type: 'image/png' }
        )
      )
    )

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      success: true,
      id: 'photo-1',
      url: 'https://blob.example/photo.png'
    })
    expect(blobPutMock.mock.calls[0][0]).toMatch(
      /^user-photos\/user-1\/\d+\.png$/
    )
  })

  it('updates the connected user avatar without creating a gallery row', async () => {
    getServerSessionMock.mockResolvedValue({
      user: { id: 'user-1', role: 'user' }
    })
    sqlMock.mockResolvedValueOnce([{ id: 'user-1' }])
    blobPutMock.mockResolvedValue({ url: 'https://blob.example/avatar.png' })

    const { POST } = await import('@/app/api/photos/upload/route')
    const response = await POST(
      photoPost(
        new File(
          [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
          'avatar.png',
          { type: 'image/png' }
        ),
        'avatar'
      )
    )
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(data).toEqual({ success: true, url: 'https://blob.example/avatar.png' })
    expect(sqlMock).toHaveBeenCalledTimes(1)
    expect(String(sqlMock.mock.calls[0][0])).toContain('UPDATE users')
    expect(String(sqlMock.mock.calls[0][0])).not.toContain('INSERT INTO photos')
  })

  it('stores valid event photo uploads under the event photo prefix', async () => {
    getServerSessionMock.mockResolvedValue({
      user: { id: 'admin-1', role: 'admin' }
    })
    blobPutMock.mockResolvedValue({ url: 'https://blob.example/event.png' })

    const { POST } = await import('@/app/api/events/photos/upload/route')
    const response = await POST(
      eventPhotoPost(
        new File(
          [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
          'event.html',
          { type: 'image/png' }
        )
      )
    )
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(data).toEqual({ success: true, url: 'https://blob.example/event.png' })
    expect(blobPutMock.mock.calls[0][0]).toMatch(
      /^event-photos\/admin-1-\d+\.png$/
    )
    expect(sqlMock).not.toHaveBeenCalled()
  })
})
