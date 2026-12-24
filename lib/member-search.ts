/** Same comparison on both sides: no case, no accent, no stray space. */
export function normalizeMemberSearch (value?: string | null) {
  return (value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

/** SQL counterpart of normalizeMemberSearch for a text column. */
export function normalizedMemberTextSql (column: string) {
  return `BTRIM(REGEXP_REPLACE(REGEXP_REPLACE(NORMALIZE(LOWER(COALESCE(${column}, '')), NFD), '[\u0300-\u036f]', '', 'g'), '\\s+', ' ', 'g'))`
}

/** A pseudonym may contain % or _: they are ordinary characters, not wildcards. */
export function escapeLike (value: string) {
  return value.replace(/[\\%_]/g, '\\$&')
}
