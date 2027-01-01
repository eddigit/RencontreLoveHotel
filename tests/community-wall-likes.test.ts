import { readFileSync } from 'fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({ sql: { query: vi.fn() } }))
vi.mock('@/lib/server-auth', () => ({ requireCurrentUser: vi.fn(async () => ({ id: 'member-1', role: 'user' })) }))
vi.mock('@/lib/content-safety-service', () => ({ enforceMemberContent: vi.fn() }))
vi.mock('@/lib/image-upload-validation', () => ({ validateImageFile: vi.fn() }))
vi.mock('@/lib/notification-service', () => ({ createNotificationInternal: vi.fn() }))
vi.mock('@vercel/blob', () => ({ put: vi.fn() }))

import { setWallPostLike } from '@/actions/community-wall-actions'
import { sql } from '@/lib/db'
import { createNotificationInternal } from '@/lib/notification-service'
import { requireCurrentUser } from '@/lib/server-auth'

const query = sql.query as any

const notify = vi.mocked(createNotificationInternal)

beforeEach(() => { query.mockReset(); notify.mockReset() })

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

  const author = { id: 'post-1', user_id: 'author-1', body: 'Soirée sur la péniche' }

  it('tells the author about a new like without naming who liked', async () => {
    query.mockResolvedValueOnce([author]).mockResolvedValueOnce([{ post_id: 'post-1' }]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ count: 1 }])
    await setWallPostLike({ postId: 'post-1', liked: true })
    expect(notify).toHaveBeenCalledTimes(1)
    expect(notify.mock.calls[0][0]).toMatchObject({ userId: 'author-1', type: 'like', metadata: { wall_post_id: 'post-1' } })
    expect(JSON.stringify(notify.mock.calls[0][0])).not.toContain('member-1')
  })

  it.each([
    ['the author likes their own post', true, { ...author, user_id: 'member-1' }, [{ post_id: 'post-1' }], []],
    ['the like already existed', true, author, [], []],
    ['a like is withdrawn', false, author, [{ post_id: 'post-1' }], []],
    ['a notice is unread or recent, or one member blocked the other', true, author, [{ post_id: 'post-1' }], [{ silenced: 1 }]]
  ])('stays silent when %s', async (_case, liked, post, changed, recent) => {
    query.mockImplementation(async (text: string) =>
      text.includes('FROM wall_posts') ? [post] : text.includes('COUNT(*)') ? [{ count: 1 }] : text.includes('FROM notifications') ? recent : changed)
    await setWallPostLike({ postId: 'post-1', liked })
    expect(notify).not.toHaveBeenCalled()
  })

  it('checks blocks in both directions with the real liker', async () => {
    query.mockResolvedValueOnce([author]).mockResolvedValueOnce([{ post_id: 'post-1' }]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ count: 1 }])
    await setWallPostLike({ postId: 'post-1', liked: true })
    expect(query.mock.calls[2][0]).toContain('(blocker_id = $1 AND blocked_id = $3) OR (blocker_id = $3 AND blocked_id = $1)')
    expect(query.mock.calls[2][1]).toEqual(['author-1', 'post-1', 'member-1'])
  })

  it('keeps the like when the notice fails', async () => {
    query.mockResolvedValueOnce([author]).mockResolvedValueOnce([{ post_id: 'post-1' }]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ count: 1 }])
    notify.mockRejectedValueOnce(new Error('down'))
    const silent = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await setWallPostLike({ postId: 'post-1', liked: true })).toEqual({ liked: true, likeCount: 1 })
    silent.mockRestore()
  })
})
