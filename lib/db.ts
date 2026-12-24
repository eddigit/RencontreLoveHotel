import { config } from 'dotenv';
config();

import { attachDatabasePool } from '@vercel/functions'
import { Pool, type PoolClient, type PoolConfig } from 'pg'
import { log } from '@/utils/logger'

let pool: Pool | null = null
let lastUsedAt = 0

type SqlProxy = {
  (strings: TemplateStringsArray, ...values: any[]): Promise<any[]>
  query<T = any>(query: string, params?: any[]): Promise<T>
}

// Les fonctions Vercel sont gelées entre deux requêtes : les connexions
// inactives sont coupées côté serveur PostgreSQL / réseau pendant ce temps.
// On ferme donc vite les connexions inactives, on active le keep-alive TCP,
// et on borne le temps de connexion pour ne pas bloquer une requête.
const POOL_TUNING: Pick<
  PoolConfig,
  'max' | 'idleTimeoutMillis' | 'connectionTimeoutMillis' | 'keepAlive' | 'keepAliveInitialDelayMillis'
> = {
  max: 5,
  idleTimeoutMillis: 10_000,
  connectionTimeoutMillis: 10_000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10_000
}

const MAX_ATTEMPTS = 3
const RETRY_BASE_DELAY_MS = 150

/** `pg` already checks the certificate for these modes: naming it silences a warning logged as an error. */
export function withExplicitSslMode (url: string) {
  return url.replace(/([?&]sslmode=)(prefer|require|verify-ca)(?=&|$)/, '$1verify-full')
}

/** PostgreSQL quotes the rejected row (a member's text) in these fields: they must never reach the logs. */
function withoutRowContent (error: unknown) {
  if (error && typeof error === 'object') {
    for (const field of ['detail', 'where', 'internalQuery']) {
      if (field in error) (error as Record<string, unknown>)[field] = undefined
    }
  }
  return error
}

function initPool() {
  if (pool) return pool
  const databaseUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL
  if (!databaseUrl) {
    throw new Error(
      'DATABASE_URL non défini. Pour exécuter des opérations serveur, créez un fichier .env.local avec DATABASE_URL ou configurez la variable d\'environnement.'
    )
  }

  const created = new Pool({
    connectionString: withExplicitSslMode(databaseUrl),
    ssl:
      process.env.DATABASE_SSL === 'true'
        ? {
            rejectUnauthorized:
              process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false'
          }
        : false,
    ...POOL_TUNING
  })

  // Sans écouteur, une connexion inactive coupée par le serveur émet une
  // erreur non gérée qui peut faire tomber toute la fonction.
  if (typeof (created as any).on === 'function') {
    created.on('error', error => {
      log('warn', 'Idle database connection dropped', {
        operation: 'pool',
        errorCode: readErrorCode(error)
      })
    })
  }

  // Closes idle connections before Vercel suspends the function, instead of finding them dead later.
  if (process.env.VERCEL) attachDatabasePool(created)

  pool = created
  return pool
}

/**
 * A suspended function wakes up with connections the server closed meanwhile, and its idle timer
 * did not run while it slept. The clock tells: past the idle delay, start again with a new pool.
 */
function currentPool() {
  const now = Date.now()
  const slept = now - lastUsedAt > (POOL_TUNING.idleTimeoutMillis ?? 0)
  if (pool && slept && pool.totalCount > 0 && pool.idleCount === pool.totalCount) {
    const stale = pool
    pool = null
    void stale.end().catch(() => {})
  }
  lastUsedAt = now
  return initPool()
}

function readErrorCode(error: unknown) {
  return typeof error === 'object' && error && 'code' in error
    ? String((error as { code: unknown }).code)
    : undefined
}

function readErrorMessage(error: unknown) {
  return error instanceof Error ? error.message.toLowerCase() : ''
}

// Échecs survenus pendant l'ouverture de la connexion : la requête n'a pas
// été envoyée, on peut toujours la rejouer sans risque.
export function isConnectionSetupError(error: unknown) {
  const code = readErrorCode(error)
  const message = readErrorMessage(error)
  return (
    code === '08P01' && message.includes('authentication timed out') ||
    code === '08001' ||
    code === '08006' ||
    code === '53300' ||
    code === '57P03' ||
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    code === 'EAI_AGAIN' ||
    message.includes('before secure tls connection was established') ||
    message.includes('timeout exceeded when trying to connect') ||
    message.includes('connection terminated due to connection timeout')
  )
}

// Connexion morte réutilisée depuis le pool : la requête a pu ne pas partir,
// mais on ne rejoue que les lectures pour ne jamais doubler une écriture.
export function isStaleConnectionError(error: unknown) {
  const code = readErrorCode(error)
  const message = readErrorMessage(error)
  return (
    code === 'ECONNRESET' ||
    code === 'EPIPE' ||
    code === '57P01' ||
    message.includes('connection terminated unexpectedly') ||
    message.includes('terminating connection due to administrator command') ||
    message.includes('client has encountered a connection error')
  )
}

export function isReadOnlyQuery(query: string) {
  const normalized = query
    .replace(/--.*$/gm, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .trim()
    .toLowerCase()
  if (!/^(select|with|show|explain)\b/.test(normalized)) return false
  return !/\b(insert|update|delete|merge|truncate|alter|create|drop|grant|revoke|nextval|setval|pg_advisory|for\s+update)\b/.test(normalized)
}

export function shouldRetryQuery(query: string, error: unknown) {
  if (isConnectionSetupError(error)) return true
  return isStaleConnectionError(error) && isReadOnlyQuery(query)
}

function wait(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function buildParameterizedQuery(
  strings: TemplateStringsArray,
  values: any[]
) {
  let text = strings[0]

  for (let index = 0; index < values.length; index += 1) {
    text += `$${index + 1}${strings[index + 1]}`
  }

  return { text, values }
}

function createSqlProxy(): SqlProxy {
  const sqlFunction = async (
    strings: TemplateStringsArray,
    ...values: any[]
  ) => {
    const query = buildParameterizedQuery(strings, values)
    return executeQuery(query.text, query.values)
  }

  const proxy = sqlFunction as SqlProxy
  proxy.query = async <T = any>(query: string, params: any[] = []) => {
    return executeQuery<T>(query, params)
  }

  return proxy
}

export const sql = createSqlProxy()

export async function executeQuery<T = any>(query: string, params: any[] = []): Promise<T> {
  let lastError: unknown
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const db = currentPool()
      const result = await db.query(query, params)
      return result.rows as T
    } catch (error) {
      lastError = error
      const retry = attempt < MAX_ATTEMPTS && shouldRetryQuery(query, error)
      log(retry ? 'warn' : 'error', retry ? 'Database query retried' : 'Database query failed', {
        operation: 'executeQuery',
        count: attempt,
        errorName: error instanceof Error ? error.name : 'UnknownError',
        errorCode: readErrorCode(error)
      })
      if (!retry) break
      await wait(RETRY_BASE_DELAY_MS * attempt)
    }
  }
  throw withoutRowContent(lastError)
}

async function connectWithRetry(): Promise<PoolClient> {
  let lastError: unknown
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      return await currentPool().connect()
    } catch (error) {
      lastError = error
      const retry = attempt < MAX_ATTEMPTS &&
        (isConnectionSetupError(error) || isStaleConnectionError(error))
      if (!retry) break
      await wait(RETRY_BASE_DELAY_MS * attempt)
    }
  }
  throw lastError
}

export async function withTransaction<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await connectWithRetry()
  let broken = false
  try {
    await client.query('BEGIN')
    const result = await operation(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    broken = isStaleConnectionError(error) || isConnectionSetupError(error)
    try { await client.query('ROLLBACK') } catch {}
    throw withoutRowContent(error)
  } finally {
    // Une connexion cassée est détruite au lieu d'être remise dans le pool.
    client.release(broken ? true : undefined)
  }
}
