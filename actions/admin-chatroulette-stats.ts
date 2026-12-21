'use server'

import { requireModerator } from '@/lib/moderation-auth'
import { sql } from '@/lib/db'
import { roulettePresence } from '@/lib/chatroulette-service'
import { rouletteTotals, type RouletteDay } from '@/lib/chatroulette-stats'

export async function getChatrouletteStats(days: number, audience: string) {
  await requireModerator()
  if (![1, 7, 30, 90].includes(days) || !['members','team','all'].includes(audience)) {
    throw new Error('Sélection invalide.')
  }
  const [presence, history] = await Promise.all([
    roulettePresence(),
    sql.query<RouletteDay[]>(`WITH dates AS (
      SELECT (now() AT TIME ZONE 'Europe/Paris')::date AS today,
        (SELECT min(day) FROM roulette_daily_stats) AS first_day
    ), calendar AS (
      SELECT today-i AS day FROM dates
      CROSS JOIN generate_series(0,$1::int-1) i WHERE today-i>=coalesce(first_day,today)
    ) SELECT c.day::text AS day,
      coalesce(sum(s.searches),0)::float8 AS searches,
      coalesce(sum(s.proposals),0)::float8 AS proposals,
      coalesce(sum(s.accepted),0)::float8 AS accepted,
      coalesce(sum(s.video),0)::float8 AS video,
      coalesce(sum(s.messages),0)::float8 AS messages,
      coalesce(sum(s.skips),0)::float8 AS skips,
      coalesce(sum(s.wait_ms),0)::float8 AS "waitMs"
    FROM calendar c LEFT JOIN roulette_daily_stats s ON s.day=c.day AND ($2::boolean IS NULL OR s.team=$2)
    GROUP BY c.day ORDER BY c.day`, [days, audience==='all' ? null : audience==='team'])
  ])
  return {presence, history, totals:rouletteTotals(history), updatedAt:new Date().toISOString()}
}
