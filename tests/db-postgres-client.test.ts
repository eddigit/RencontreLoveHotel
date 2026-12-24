import { beforeEach, describe, expect, it, vi } from 'vitest'

const queryMock = vi.fn()
const onMock = vi.fn()
const poolConstructorMock = vi.fn(() => ({ query: queryMock, on: onMock }))

vi.mock('dotenv', () => ({
  config: vi.fn()
}))

vi.mock('pg', () => ({
  Pool: poolConstructorMock
}))

function pgError(message: string, code?: string) {
  return Object.assign(new Error(message), code ? { code } : {})
}

describe('PostgreSQL database client', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    queryMock.mockReset()
    process.env.DATABASE_URL = 'postgresql://lhr:secret@vps2.local:5432/lhr'
    delete process.env.POSTGRES_URL
  })

  it('uses a standard PostgreSQL pool instead of Neon', async () => {
    queryMock.mockResolvedValueOnce({ rows: [{ ok: true }] })

    const { executeQuery } = await import('../lib/db')
    const result = await executeQuery('SELECT $1::boolean AS ok', [true])

    expect(poolConstructorMock).toHaveBeenCalledWith(expect.objectContaining({
      connectionString: 'postgresql://lhr:secret@vps2.local:5432/lhr',
      ssl: false
    }))
    expect(queryMock).toHaveBeenCalledWith('SELECT $1::boolean AS ok', [true])
    expect(result).toEqual([{ ok: true }])
  })

  it('configures the pool for serverless: short idle timeout, keep-alive and idle error handler', async () => {
    queryMock.mockResolvedValueOnce({ rows: [] })

    const { executeQuery } = await import('../lib/db')
    await executeQuery('SELECT 1')

    expect(poolConstructorMock).toHaveBeenCalledWith(expect.objectContaining({
      keepAlive: true,
      idleTimeoutMillis: expect.any(Number),
      connectionTimeoutMillis: expect.any(Number)
    }))
    expect(onMock).toHaveBeenCalledWith('error', expect.any(Function))
    const handler = onMock.mock.calls[0][1]
    expect(() => handler(pgError('Connection terminated unexpectedly'))).not.toThrow()
  })

  it('replaces connections left idle while the function was suspended, never a busy pool', async () => {
    const endMock = vi.fn().mockResolvedValue(undefined)
    const created = { query: queryMock, on: onMock, end: endMock, totalCount: 1, idleCount: 1 }
    poolConstructorMock.mockImplementationOnce(() => created as any)
    queryMock.mockResolvedValue({ rows: [] })
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
    const { executeQuery } = await import('../lib/db')

    await executeQuery('SELECT 1')
    clock.mockReturnValue(1_005_000)
    await executeQuery('SELECT 1')
    expect(poolConstructorMock).toHaveBeenCalledTimes(1)

    created.idleCount = 0
    clock.mockReturnValue(1_100_000)
    await executeQuery('SELECT 1')
    expect(endMock).not.toHaveBeenCalled()

    created.idleCount = 1
    clock.mockReturnValue(1_200_000)
    await executeQuery('SELECT 1')
    expect(poolConstructorMock).toHaveBeenCalledTimes(2)
    expect(endMock).toHaveBeenCalledOnce()
    clock.mockRestore()
  })

  it('supports tagged-template SQL with positional parameters', async () => {
    queryMock.mockResolvedValueOnce({ rows: [{ id: 'user-1' }] })

    const { sql } = await import('../lib/db')
    const result = await sql`SELECT id FROM users WHERE email = ${'a@b.test'} AND role = ${'admin'}`

    expect(queryMock).toHaveBeenCalledWith(
      'SELECT id FROM users WHERE email = $1 AND role = $2',
      ['a@b.test', 'admin']
    )
    expect(result).toEqual([{ id: 'user-1' }])
  })

  it('retries any query when the connection could not be established', async () => {
    queryMock
      .mockRejectedValueOnce(pgError('Authentication timed out', '08P01'))
      .mockRejectedValueOnce(pgError('Client network socket disconnected before secure TLS connection was established', 'ECONNRESET'))
      .mockResolvedValueOnce({ rows: [{ id: 'photo-1' }] })

    const { sql } = await import('../lib/db')
    const result = await sql`UPDATE users SET avatar = ${'https://x'} WHERE id = ${'u1'}`

    expect(queryMock).toHaveBeenCalledTimes(3)
    expect(result).toEqual([{ id: 'photo-1' }])
  })

  it('retries read queries on a stale pooled connection', async () => {
    queryMock
      .mockRejectedValueOnce(pgError('Connection terminated unexpectedly'))
      .mockResolvedValueOnce({ rows: [{ count: '2' }] })

    const { sql } = await import('../lib/db')
    const result = await sql`SELECT COUNT(*) FROM photos WHERE user_id = ${'u1'}`

    expect(queryMock).toHaveBeenCalledTimes(2)
    expect(result).toEqual([{ count: '2' }])
  })

  it('never replays a write after a mid-query connection loss', async () => {
    queryMock.mockRejectedValueOnce(pgError('read ECONNRESET', 'ECONNRESET'))

    const { sql } = await import('../lib/db')
    await expect(
      sql`INSERT INTO photos (user_id, url) VALUES (${'u1'}, ${'https://x'}) RETURNING id`
    ).rejects.toThrow('read ECONNRESET')
    expect(queryMock).toHaveBeenCalledTimes(1)
  })

  it('does not retry SQL errors', async () => {
    queryMock.mockRejectedValueOnce(pgError('duplicate key value', '23505'))

    const { executeQuery } = await import('../lib/db')
    await expect(executeQuery('SELECT 1')).rejects.toThrow('duplicate key value')
    expect(queryMock).toHaveBeenCalledTimes(1)
  })

  it('classifies read-only queries conservatively', async () => {
    const { isReadOnlyQuery } = await import('../lib/db')
    expect(isReadOnlyQuery('  SELECT * FROM users')).toBe(true)
    expect(isReadOnlyQuery('WITH x AS (SELECT 1) SELECT * FROM x')).toBe(true)
    expect(isReadOnlyQuery('WITH x AS (DELETE FROM a RETURNING *) SELECT * FROM x')).toBe(false)
    expect(isReadOnlyQuery('SELECT * FROM users FOR UPDATE')).toBe(false)
    expect(isReadOnlyQuery('UPDATE users SET a = 1')).toBe(false)
  })
})
