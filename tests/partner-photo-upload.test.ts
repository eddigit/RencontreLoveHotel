import { readFileSync } from 'fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const requireAdminMock = vi.hoisted(() => vi.fn())
const putMock = vi.hoisted(() => vi.fn())
vi.mock('@/lib/server-auth', () => ({ requireAdmin: requireAdminMock }))
vi.mock('@vercel/blob', () => ({ put: putMock }))
vi.mock('sharp', () => ({ default: () => ({ rotate: () => ({ resize: () => ({ webp: () => ({ toBuffer: async () => Buffer.from('webp') }) }) }) }) }))

import { POST } from '@/app/api/admin/partners/photos/route'

const jpeg = () => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])], 'lieu.jpg', { type: 'image/jpeg' })
const request = (file?: File) => {
  const body = new FormData()
  if (file) body.append('photo', file)
  return new Request('https://site.test/api/admin/partners/photos', { method: 'POST', body })
}

beforeEach(() => {
  requireAdminMock.mockReset(); requireAdminMock.mockResolvedValue({ id: 'admin', role: 'admin' })
  putMock.mockReset(); putMock.mockResolvedValue({ url: 'https://abc.public.blob.vercel-storage.com/partners/x.webp' })
})

describe('partner photo upload', () => {
  it('is reserved to administrators', async () => {
    requireAdminMock.mockRejectedValue(new Error('Accès administrateur requis'))
    expect((await POST(request(jpeg()))).status).toBe(403)
    expect(putMock).not.toHaveBeenCalled()
  })

  it('refuses a missing or non-image file', async () => {
    expect((await POST(request())).status).toBe(400)
    expect((await POST(request(new File(['hello'], 'x.txt', { type: 'text/plain' })))).status).toBe(400)
    expect(putMock).not.toHaveBeenCalled()
  })

  it('stores a resized webp under partners/ and returns its address', async () => {
    const response = await POST(request(jpeg()))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ url: 'https://abc.public.blob.vercel-storage.com/partners/x.webp' })
    const [path, , options] = putMock.mock.calls[0]
    expect(path).toMatch(/^partners\/[0-9a-f-]{36}\.webp$/)
    expect(options).toMatchObject({ access: 'public', contentType: 'image/webp' })
  })

  it('offers upload buttons for the gallery and the cover in the partner panel', () => {
    const panel = readFileSync('components/admin-partners/partner-panel.tsx', 'utf8')
    expect(panel).toContain("<PhotoUploadButton multiple label='Envoyer des photos'")
    expect(panel).toContain("<PhotoUploadButton label='Envoyer la photo de couverture'")
  })
})
