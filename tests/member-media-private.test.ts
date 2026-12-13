import { beforeEach, describe, expect, it, vi } from 'vitest'

const sessionMock = vi.hoisted(() => vi.fn())
const queryMock = vi.hoisted(() => vi.fn())
const getMock = vi.hoisted(() => vi.fn())

vi.mock('next-auth/next', () => ({ getServerSession: sessionMock }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/db', () => ({ sql: { query: queryMock } }))
vi.mock('@vercel/blob', () => ({ get: getMock, head: vi.fn(), put: vi.fn() }))

import { isMemberMediaPath, isOwnMessageAttachment, memberMediaPath, pathnameFromMemberMedia } from '@/lib/member-media-path'
import { defaultMemberImage, isThirdPartyAccountPhoto } from '@/lib/default-member-image'
import { hasEligibleMemberPhoto } from '@/lib/member-photo'
import { messageAttachmentSchema } from '@/lib/validation'

const ALICE = '11111111-1111-4111-8111-111111111111'
const BOB = '22222222-2222-4222-8222-222222222222'

describe('adresses des médias privés', () => {
  it('reconnaît seulement les dossiers de membres, sans remontée de chemin', () => {
    expect(pathnameFromMemberMedia(memberMediaPath('user-photos/a b.png'))).toBe('user-photos/a b.png')
    expect(isMemberMediaPath('/api/media/message-attachments/x/y.jpg')).toBe(true)
    expect(isMemberMediaPath('/api/media/partners/x.webp')).toBe(false)
    expect(isMemberMediaPath('/api/media/user-photos/../secret')).toBe(false)
    expect(isMemberMediaPath('https://evil.example/api/media/user-photos/x')).toBe(false)
  })
  it('une pièce jointe doit venir du dossier de son expéditeur', () => {
    expect(isOwnMessageAttachment(`/api/media/message-attachments/${ALICE}/1-a.jpg`, ALICE)).toBe(true)
    expect(isOwnMessageAttachment(`/api/media/message-attachments/${BOB}/1-a.jpg`, ALICE)).toBe(false)
    expect(isOwnMessageAttachment('https://evil.example/a.jpg', ALICE)).toBe(false)
    expect(isOwnMessageAttachment(`https://abc.public.blob.vercel-storage.com/message-attachments/${ALICE}/1.jpg`, ALICE)).toBe(true)
  })
  it('la validation des messages accepte les adresses internes', () => {
    const base = { mediaType: 'image', mimeType: 'image/jpeg', sizeBytes: 10 }
    expect(messageAttachmentSchema.safeParse({ ...base, url: `/api/media/message-attachments/${ALICE}/a.jpg` }).success).toBe(true)
    expect(messageAttachmentSchema.safeParse({ ...base, url: 'javascript:alert(1)' }).success).toBe(false)
  })
  it('une photo privée compte comme vraie photo de membre', () => {
    expect(hasEligibleMemberPhoto('/api/media/user-photos/u/1.jpg')).toBe(true)
  })
})

describe('RGPD : photos de compte Google', () => {
  it('ne sont jamais affichées', () => {
    expect(isThirdPartyAccountPhoto('https://lh3.googleusercontent.com/a/ACg8x=s96-c')).toBe(true)
    expect(defaultMemberImage({ avatar: 'https://lh3.googleusercontent.com/a/x', gender: 'female' })).toBe('/default-member-woman.jpg')
    expect(defaultMemberImage({ avatar: '/api/media/user-photos/u/1.jpg' })).toBe('/api/media/user-photos/u/1.jpg')
  })
})

describe('/api/media : contrôle d’accès', () => {
  beforeEach(() => {
    sessionMock.mockReset(); queryMock.mockReset(); getMock.mockReset()
    vi.stubEnv('MEDIA_PRIVATE_READ_WRITE_TOKEN', 'vercel_blob_rw_test')
    getMock.mockResolvedValue({
      statusCode: 200,
      stream: new Response('img').body,
      headers: new Headers({ etag: '"e"', 'content-length': '3' }),
      blob: { contentType: 'image/jpeg' }
    })
  })
  const call = async (path: string) => {
    const { GET } = await import('@/app/api/media/[...path]/route')
    return GET(new Request(`https://x.test/api/media/${path}`) as any, { params: Promise.resolve({ path: path.split('/') }) })
  }
  const member = (overrides = {}) => ({ id: ALICE, role: 'user', status: 'active', is_banned: false, ...overrides })

  it('refuse sans connexion (401), sans rien lire', async () => {
    sessionMock.mockResolvedValue(null)
    expect((await call('user-photos/u/1.jpg')).status).toBe(401)
    expect(getMock).not.toHaveBeenCalled()
  })
  it('sert une photo de profil à un membre actif, en cache privé', async () => {
    sessionMock.mockResolvedValue({ user: { id: ALICE } })
    queryMock.mockResolvedValueOnce([member()])
    const res = await call('user-photos/u/1.jpg')
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('private, max-age=3600')
    expect(getMock).toHaveBeenCalledWith('user-photos/u/1.jpg', expect.objectContaining({ access: 'private' }))
  })
  it('refuse un membre banni', async () => {
    sessionMock.mockResolvedValue({ user: { id: ALICE } })
    queryMock.mockResolvedValueOnce([member({ is_banned: true })])
    expect((await call('user-photos/u/1.jpg')).status).toBe(404)
  })
  it('pièce jointe : refusée hors de la conversation, servie à un participant', async () => {
    sessionMock.mockResolvedValue({ user: { id: ALICE } })
    queryMock.mockResolvedValueOnce([member()]).mockResolvedValueOnce([{ ok: false }])
    expect((await call(`message-attachments/${BOB}/1-a.jpg`)).status).toBe(404)
    queryMock.mockResolvedValueOnce([member()]).mockResolvedValueOnce([{ ok: true }])
    expect((await call(`message-attachments/${BOB}/1-a.jpg`)).status).toBe(200)
    expect(queryMock.mock.calls.at(-1)?.[1]).toEqual([`/api/media/message-attachments/${BOB}/1-a.jpg`, ALICE])
  })
  it('refuse un dossier inconnu', async () => {
    sessionMock.mockResolvedValue({ user: { id: ALICE } })
    expect((await call('partners/x.webp')).status).toBe(404)
  })
})

describe('/api/media : un fichier de membre ne s’exécute jamais', () => {
  beforeEach(() => { sessionMock.mockReset(); queryMock.mockReset(); getMock.mockReset(); vi.stubEnv('MEDIA_PRIVATE_READ_WRITE_TOKEN', 'vercel_blob_rw_test') })
  it('un SVG est servi en téléchargement inerte, avec protection', async () => {
    sessionMock.mockResolvedValue({ user: { id: ALICE } })
    queryMock.mockResolvedValueOnce([{ id: ALICE, role: 'user', status: 'active', is_banned: false }])
    getMock.mockResolvedValue({ statusCode: 200, stream: new Response('<svg/>').body, headers: new Headers(), blob: { contentType: 'image/svg+xml' } })
    const { GET } = await import('@/app/api/media/[...path]/route')
    const res = await GET(new Request('https://x.test/api/media/user-photos/u/x.svg') as any, { params: Promise.resolve({ path: ['user-photos', 'u', 'x.svg'] }) })
    expect(res.headers.get('content-type')).toBe('application/octet-stream')
    expect(res.headers.get('content-disposition')).toBe('attachment')
    expect(res.headers.get('content-security-policy')).toContain('sandbox')
  })
})
