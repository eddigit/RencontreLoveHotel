#!/usr/bin/env node
/**
 * Recopie les médias de membres du stockage Blob PUBLIC vers le stockage
 * PRIVÉ (lib/member-media.ts) et remplace leurs adresses en base par
 * /api/media/…, servi seulement aux membres autorisés.
 *
 * - Colonnes : photos.url, users.avatar, message_attachments.url, wall_posts.image_url.
 * - Ne touche pas : photos d'événements et de partenaires (publiques par choix),
 *   avatars Google, preuves figées de modération (empreinte scellée).
 * - Ne supprime AUCUN fichier public : la suppression des anciennes copies
 *   est une étape séparée, sur décision humaine.
 * - RGPD : retire de users.avatar les photos de compte Google (reprises à
 *   l'inscription « Se connecter avec Google ») ; le membre choisit sa photo.
 * - Écrit un journal JSON (ancienne adresse → nouvelle) pour le retour arrière.
 *
 * Usage :
 *   DATABASE_URL=… MEDIA_PRIVATE_READ_WRITE_TOKEN=… node scripts/migrate-member-media-private.mjs            (simulation)
 *   DATABASE_URL=… MEDIA_PRIVATE_READ_WRITE_TOKEN=… node scripts/migrate-member-media-private.mjs --apply    (exécution)
 *   … --rollback <journal.json>   (remet les anciennes adresses publiques en base)
 */
import { writeFileSync, readFileSync } from 'node:fs'
import pg from 'pg'
import { put } from '@vercel/blob'

const APPLY = process.argv.includes('--apply')
const rollbackIndex = process.argv.indexOf('--rollback')
const token = process.env.MEDIA_PRIVATE_READ_WRITE_TOKEN?.trim()
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL requis')

const PUBLIC_MEDIA = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/(.+)$/i
const FOLDERS = ['user-photos/', 'message-attachments/', 'community-wall/']
const COLUMNS = [
  { table: 'photos', column: 'url' },
  { table: 'users', column: 'avatar' },
  { table: 'message_attachments', column: 'url' },
  { table: 'wall_posts', column: 'image_url' }
]

const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()

if (rollbackIndex > 0) {
  const journal = JSON.parse(readFileSync(process.argv[rollbackIndex + 1], 'utf8'))
  let restored = 0
  for (const { table, column, id, from, to } of journal.updates) {
    const res = await client.query(`UPDATE ${table} SET ${column} = $1 WHERE id = $2 AND ${column} IS NOT DISTINCT FROM $3`, [from, id, to])
    restored += res.rowCount
  }
  console.log(`Retour arrière : ${restored} adresses publiques remises sur ${journal.updates.length}.`)
  await client.end()
  process.exit(0)
}
if (APPLY && !token) throw new Error('MEDIA_PRIVATE_READ_WRITE_TOKEN requis pour --apply')

/** Chemin privé : même chemin si le dossier est connu, sinon rangé sous user-photos/legacy/. */
function privatePathname(publicPathname) {
  const decoded = decodeURIComponent(publicPathname)
  if (FOLDERS.some(folder => decoded.startsWith(folder))) return decoded
  return `user-photos/legacy/${decoded.replace(/\//g, '-')}`
}
const mediaPath = pathname => `/api/media/${pathname.split('/').map(encodeURIComponent).join('/')}`

const rows = []
for (const { table, column } of COLUMNS) {
  const res = await client.query(`SELECT id, ${column} AS url FROM ${table} WHERE ${column} ~* '^https://[a-z0-9]+\\.public\\.blob\\.vercel-storage\\.com/'`)
  for (const row of res.rows) rows.push({ table, column, id: row.id, url: row.url })
}

const copies = new Map() // ancienne adresse → nouvelle adresse (une seule copie par fichier)
for (const { url } of rows) {
  if (copies.has(url)) continue
  const match = PUBLIC_MEDIA.exec(url)
  if (!match) continue
  copies.set(url, { pathname: privatePathname(match[1].split('?')[0]) })
}

const thirdParty = (await client.query(
  `SELECT id, avatar AS url FROM users WHERE avatar ~* '^https?://([a-z0-9-]+\\.)*(googleusercontent\\.com|ggpht\\.com|fbcdn\\.net|fbsbx\\.com)/'`
)).rows

console.log(`${rows.length} adresses à remplacer, ${copies.size} fichiers distincts à recopier, ${thirdParty.length} photos de compte Google à retirer.`)
if (!APPLY) {
  for (const [from, { pathname }] of [...copies].slice(0, 8)) console.log(`  ${from.replace(/^https:\/\/[^/]+/, '…')}  →  ${mediaPath(pathname)}`)
  console.log('Simulation : rien n’a été modifié. Relancer avec --apply.')
  await client.end()
  process.exit(0)
}

const journal = { startedAt: new Date().toISOString(), copies: [], failures: [], updates: [] }
const stamp = journal.startedAt.replace(/[:.]/g, '-')
const save = () => writeFileSync(`media-private-migration-${stamp}.json`, JSON.stringify(journal, null, 1))
let done = 0
for (const [from, entry] of copies) {
  try {
    const response = await fetch(from)
    if (!response.ok) throw new Error(`lecture ${response.status}`)
    const body = Buffer.from(await response.arrayBuffer())
    const blob = await put(entry.pathname, body, {
      access: 'private',
      token,
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: response.headers.get('content-type') || undefined
    })
    entry.to = mediaPath(blob.pathname)
    journal.copies.push({ from, to: entry.to, bytes: body.byteLength })
  } catch (error) {
    journal.failures.push({ from, error: String(error?.message || error) })
  }
  if (++done % 25 === 0) { console.log(`  ${done}/${copies.size} recopiés`); save() }
}

for (const row of rows) {
  const to = copies.get(row.url)?.to
  if (!to) continue
  const res = await client.query(`UPDATE ${row.table} SET ${row.column} = $1 WHERE id = $2 AND ${row.column} = $3`, [to, row.id, row.url])
  if (res.rowCount) journal.updates.push({ table: row.table, column: row.column, id: row.id, from: row.url, to })
}
for (const row of thirdParty) {
  const res = await client.query('UPDATE users SET avatar = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = $1 AND avatar = $2', [row.id, row.url])
  if (res.rowCount) journal.updates.push({ table: 'users', column: 'avatar', id: row.id, from: row.url, to: null, reason: 'third_party_account_photo' })
}
journal.finishedAt = new Date().toISOString()
save()
console.log(`Terminé : ${journal.copies.length} fichiers recopiés, ${journal.failures.length} échecs, ${journal.updates.length} adresses remplacées.`)
console.log(`Journal : media-private-migration-${stamp}.json`)
await client.end()
