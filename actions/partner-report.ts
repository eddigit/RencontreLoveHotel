'use server'

import { z } from 'zod'
import { requireAdmin } from '@/lib/server-auth'
import { sql } from '@/lib/db'
import { asReport, parseReport, reportKeyPrefix, type PartnerReport } from '@/lib/partner-report'

function optionKey(partnerId: string) {
  return reportKeyPrefix + z.string().uuid().parse(partnerId).toLowerCase()
}

export async function readPartnerReport(partnerId: string) {
  await requireAdmin()
  const [row] = await sql.query('SELECT value FROM options WHERE name=$1', [optionKey(partnerId)])
  return parseReport(row?.value)
}

export async function savePartnerReport(partnerId: string, report: PartnerReport | null): Promise<{ok:boolean,error?:string}> {
  await requireAdmin()
  const key = optionKey(partnerId)
  if (report === null) {
    await sql.query('DELETE FROM options WHERE name=$1', [key])
    return { ok: true }
  }
  const normalized = asReport(report)
  if (!normalized) return { ok: false, error: 'Vérifiez le titre et l’adresse du reportage.' }
  const [saved] = await sql.query(
    `INSERT INTO options (name,value)
      SELECT $1,$2 WHERE EXISTS (SELECT 1 FROM partners WHERE id=$3)
      ON CONFLICT (name) DO UPDATE SET value=excluded.value,updated_at=now()
      RETURNING name`,
    [key, JSON.stringify(normalized), partnerId]
  )
  return saved ? { ok: true } : { ok: false, error: 'Fiche partenaire introuvable.' }
}
