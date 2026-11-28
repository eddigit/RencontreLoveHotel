import { beforeEach, describe, expect, it, vi } from 'vitest'

const requireAdminMock = vi.hoisted(() => vi.fn())
vi.mock('@/lib/db', () => ({ sql: { query: vi.fn() } }))
vi.mock('@/lib/server-auth', () => ({ requireAdmin: requireAdminMock }))
vi.mock('sharp', () => ({ default: vi.fn() }))

import { getAdminPhotoGallery } from '@/actions/admin-photo-gallery-actions'
import { GET } from '@/app/api/admin/photos/thumbnail/route'
import { isFetchableImageUrl, isManagedMediaUrl } from '@/lib/admin-photo-gallery'
import { sql } from '@/lib/db'

const query = sql.query as any
const PHOTO = '11111111-1111-4111-8111-111111111111'
const url = (params: string) => new Request(`https://site.test/api/admin/photos/thumbnail?${params}`)

beforeEach(() => {
  query.mockReset()
  requireAdminMock.mockReset()
  requireAdminMock.mockResolvedValue({ id: 'admin', role: 'admin' })
})

describe('admin photo gallery', () => {
  it('requires admin access before reading any image', async () => {
    requireAdminMock.mockRejectedValue(new Error('Accès administrateur requis'))
    await expect(getAdminPhotoGallery()).rejects.toThrow('administrateur')
    expect((await GET(url(`source=profile&id=${PHOTO}`))).status).toBe(403)
    expect(query).not.toHaveBeenCalled()
  })

  it('lists profile photos, galleries, wall and message images by page without exposing their address', async () => {
    query.mockResolvedValueOnce([
      { id: PHOTO, source: 'profile', user_id: 'member-1', is_primary: true, created_at: '2026-11-20T10:00:00Z', member_name: 'Ines', member_active: true, total: 61 }
    ])
    const gallery = await getAdminPhotoGallery({ page: 1, source: 'profile' })

    const [text, params] = query.mock.calls[0]
    expect(text).toContain('FROM photos p')
    expect(text).toContain('FROM wall_posts wp')
    expect(text).toContain('FROM users u')
    expect(text).toContain("FROM message_attachments ma")
    expect(text).toContain("ma.media_type = 'image'")
    expect(text).not.toMatch(/m\.content|\bcontent\b/)
    expect(text).not.toContain('private_album')
    expect(params).toEqual(['profile', 60, 60])
    expect(gallery.total).toBe(61)
    expect(gallery.items[0]).toEqual({
      id: PHOTO, source: 'profile', memberId: 'member-1', memberName: 'Ines',
      memberActive: true, isPrimary: true, createdAt: '2026-11-20T10:00:00.000Z'
    })
    expect(JSON.stringify(gallery)).not.toContain('http')
  })

  it('serves only images held in the site storage', async () => {
    expect(isManagedMediaUrl('https://abc.public.blob.vercel-storage.com/photo.webp')).toBe(true)
    expect(isManagedMediaUrl('https://evil.test/blob.vercel-storage.com/x.png')).toBe(false)
    expect(isManagedMediaUrl('http://abc.public.blob.vercel-storage.com/photo.webp')).toBe(false)

    expect(isFetchableImageUrl('avatar', 'https://lh3.googleusercontent.com/a/x')).toBe(true)
    expect(isFetchableImageUrl('message', 'https://lh3.googleusercontent.com/a/x')).toBe(false)
    expect((await GET(url('source=profile&id=not-an-id'))).status).toBe(400)
    expect((await GET(url(`source=autre&id=${PHOTO}`))).status).toBe(400)
    query.mockResolvedValueOnce([{ url: 'https://internal.test/secret' }])
    expect((await GET(url(`source=profile&id=${PHOTO}`))).status).toBe(415)
    query.mockResolvedValueOnce([])
    expect((await GET(url(`source=wall&id=${PHOTO}`))).status).toBe(404)
  })
})
