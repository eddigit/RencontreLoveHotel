// Prépare la vitrine membres pour les cinq premiers partenaires :
//   1 Love Hôtel Paris Châtelet   → love-hotel-chatelet
//   2 Love Hôtel Paris Pigalle    → love-hotel-pigalle
//   3 Sweet Paradise / My Sweet Fantasy → sweet-paradise
//   4 Conciergerie Joug (créée si absente, partenaire interne) → conciergerie-joug
//   5 Divine Alcôve               → divine-alcove
//
// Pour chacun : « À la une » avec son rang, adresse publique, et une
// présentation de lieu VIDE EN BROUILLON si elle manque. Rien n'est publié,
// aucune description, photo, offre ni code n'est inventé : la fiche reste à
// compléter dans l'admin. Le statut, le responsable et tous les champs de
// prospection ne sont jamais modifiés.
//
// Lecture seule par défaut (transaction BEGIN READ ONLY, rien n'est écrit).
//   node scripts/seed-first-partners.mjs           → affiche ce qui serait fait
//   node scripts/seed-first-partners.mjs --apply   → l'écrit (une transaction)
// DATABASE_URL (et DATABASE_SSL=true au besoin) vient de l'environnement.
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..')

export const FIRST_PARTNERS = [
  { name: 'Love Hôtel Paris Châtelet', slug: 'love-hotel-chatelet', rank: 1 },
  { name: 'Love Hôtel Paris Pigalle', slug: 'love-hotel-pigalle', rank: 2 },
  { name: 'Sweet Paradise / My Sweet Fantasy', slug: 'sweet-paradise', rank: 3 },
  { name: 'Conciergerie Joug', slug: 'conciergerie-joug', rank: 4, internal: true },
  { name: 'Divine Alcôve', slug: 'divine-alcove', rank: 5 }
]

/** Internal partner created when missing: no e-mail, nothing to prospect. */
export const CONCIERGERIE = { venueName: 'Conciergerie Joug', venueType: 'other', category: 'Conciergerie', city: 'Paris' }

/** Same as normalizeLabel / normalizePartnerName in lib/partners.ts (the import key's name part). */
export function normalizeLabel (value) {
  return String(value ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Name part of `import_key` (`<normalized name>|<postal code>`), or the normalized venue name. */
export function partnerNameKey (row) {
  if (row.import_key) return String(row.import_key).split('|')[0]
  return normalizeLabel(row.venue_name)
}

/**
 * Decides, without touching the database, what to do for each of the five.
 * `partners`: rows { id, venue_name, import_key, featured, featured_rank, public_slug, has_venue }.
 */
export function planFirstPartners (partners) {
  const plan = []
  for (const target of FIRST_PARTNERS) {
    const key = normalizeLabel(target.name)
    const matches = partners.filter(row => partnerNameKey(row) === key || normalizeLabel(row.venue_name) === key)
    const step = { rank: target.rank, name: target.name, slug: target.slug, partnerId: null, actions: [], warning: null }
    if (matches.length > 1) {
      step.warning = `${matches.length} fiches portent ce nom : rien n'est fait, à trancher dans l'admin`
      plan.push(step)
      continue
    }
    const row = matches[0]
    if (!row && !target.internal) {
      step.warning = "introuvable : lancez d'abord l'import CSV des prospects"
      plan.push(step)
      continue
    }
    const slugOwner = partners.find(other => other.public_slug === target.slug && other.id !== row?.id)
    if (slugOwner) {
      step.warning = `adresse « ${target.slug} » déjà prise par « ${slugOwner.venue_name} » : rien n'est fait`
      plan.push(step)
      continue
    }
    if (!row) {
      step.actions.push('create_partner', 'set_showcase', 'create_draft_venue')
      plan.push(step)
      continue
    }
    step.partnerId = row.id
    if (row.featured !== true || Number(row.featured_rank) !== target.rank || row.public_slug !== target.slug) step.actions.push('set_showcase')
    if (!row.has_venue) step.actions.push('create_draft_venue')
    plan.push(step)
  }
  return plan
}

const ACTION_LABELS = {
  create_partner: 'créer la fiche interne',
  set_showcase: 'à la une + rang + adresse publique',
  create_draft_venue: 'présentation vide en brouillon'
}

function printPlan (plan, applied) {
  console.table(plan.map(step => ({
    rang: step.rank,
    partenaire: step.name,
    adresse: `/partenaires/${step.slug}`,
    [applied ? 'fait' : 'à faire']: step.warning ? '—' : step.actions.length ? step.actions.map(a => ACTION_LABELS[a]).join(', ') : 'déjà à jour',
    remarque: step.warning ?? ''
  })))
}

const READ_SQL = `
  SELECT p.id, p.venue_name, p.import_key, p.featured, p.featured_rank, p.public_slug,
         EXISTS (SELECT 1 FROM partner_venues v WHERE v.partner_id = p.id) AS has_venue
  FROM partners p
`

// The only statements this script can write. None names status, owner or a prospecting column.
export const WRITE_SQL = {
  createPartner: `INSERT INTO partners (venue_name, venue_type, category, city)
    VALUES ($1, $2, $3, $4) RETURNING id`,
  setShowcase: `UPDATE partners SET featured = TRUE, featured_rank = $2, public_slug = $3, updated_at = CURRENT_TIMESTAMP
    WHERE id = $1`,
  createDraftVenue: `INSERT INTO partner_venues (partner_id, status) VALUES ($1, 'draft')
    ON CONFLICT (partner_id) DO NOTHING`
}

async function main () {
  const apply = process.argv.includes('--apply')
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL absent de l’environnement.')
  const { Pool } = createRequire(join(ROOT, 'package.json'))('pg')
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 1,
    ssl: process.env.DATABASE_SSL === 'true'
      ? { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false' }
      : false
  })
  const client = await pool.connect()
  /** Every write goes through here: refused unless --apply was given. */
  const write = (text, params) => {
    if (!apply) throw new Error('Écriture refusée : mode lecture seule (ajoutez --apply).')
    return client.query(text, params)
  }
  try {
    await client.query(apply ? 'BEGIN' : 'BEGIN READ ONLY')
    const { rows } = await client.query(READ_SQL)
    const plan = planFirstPartners(rows)
    if (apply) {
      for (const step of plan) {
        if (step.warning) continue
        let id = step.partnerId
        if (step.actions.includes('create_partner')) {
          const created = await write(WRITE_SQL.createPartner, [CONCIERGERIE.venueName, CONCIERGERIE.venueType, CONCIERGERIE.category, CONCIERGERIE.city])
          id = created.rows[0].id
        }
        if (step.actions.includes('set_showcase')) await write(WRITE_SQL.setShowcase, [id, step.rank, step.slug])
        if (step.actions.includes('create_draft_venue')) await write(WRITE_SQL.createDraftVenue, [id])
      }
      await client.query('COMMIT')
    } else {
      await client.query('ROLLBACK')
    }
    printPlan(plan, apply)
    console.log(apply
      ? 'Écrit. Les présentations restent en brouillon : description, photos, offre et code se complètent dans l’admin.'
      : 'Lecture seule : rien n’a été écrit. Relancez avec --apply pour appliquer.')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
    await pool.end()
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}
