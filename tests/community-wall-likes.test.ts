import { readFileSync } from 'fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({ sql: { query: vi.fn() } }))
vi.mock('@/lib/server-auth', () => ({ requireCurrentUser: vi.fn(async () => ({ id: 'member-1', role: 'user' })) }))
vi.mock('@/lib/content-safety-service', () => ({ enforceMemberContent: vi.fn() }))
vi.mock('@/lib/image-upload-validation', () => ({ validateImageFile: vi.fn() }))
vi.mock('@vercel/blob', () => ({ put: vi.fn() }))

import { setWallPostLike } from '@/actions/community-wall-actions'
import { sql } from '@/lib/db'
import { requireCurrentUser } from '@/lib/server-auth'

const query = sql.query as any

beforeEach(() => query.mockReset())

describe('wall post likes', () => {
  it.each([[true, 'INSERT INTO wall_post_likes'], [false, 'DELETE FROM wall_post_likes']])(
    'stores the requested state (%s) for the signed-in member and returns the real count', async (liked, statement) => {
      query.mockResolvedValueOnce([{ id: 'post-1' }]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ count: '4' }])
      expect(await setWallPostLike({ postId: 'post-1', liked })).toEqual({ liked, likeCount: 4 })
      expect(query.mock.calls[1][0]).toContain(statement)
      expect(query.mock.calls[1][1]).toEqual(['post-1', 'member-1'])
    })

  it('refuses a hidden, removed or expired post', async () => {
    query.mockResolvedValueOnce([])
    await expect(setWallPostLike({ postId: 'post-1', liked: true })).rejects.toThrow('introuvable')
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('refuses a visitor who is not signed in', async () => {
    vi.mocked(requireCurrentUser).mockRejectedValueOnce(new Error('Non autorise'))
    await expect(setWallPostLike({ postId: 'post-1', liked: true })).rejects.toThrow()
    expect(query).not.toHaveBeenCalled()
  })

  it('allows one like per member and post in the database', () => {
    expect(readFileSync('migrations/20270101_wall_post_likes.sql', 'utf8')).toContain('PRIMARY KEY (post_id, user_id)')
  })
})
