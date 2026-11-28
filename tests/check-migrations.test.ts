import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { declaredSchema } from '../scripts/check-migrations.mjs'

describe('release gate on database migrations', () => {
  it('reads every table and added column declared by the migrations', () => {
    const declared = declaredSchema() as Array<{ table: string; column: string | null }>
    expect(declared.length).toBeGreaterThan(100)
    expect(declared).toContainEqual(expect.objectContaining({ table: 'user_profiles', column: 'bdsm_roles_public' }))
    expect(declared).toContainEqual(expect.objectContaining({ table: 'member_activity_email_deliveries', column: null }))
  })

  it('runs before the build in verify:release, read-only, and deletes the pulled variables', () => {
    const scripts = JSON.parse(readFileSync('package.json', 'utf8')).scripts
    expect(scripts['verify:release']).toContain('npm run check:migrations && npm run build')
    const source = readFileSync('scripts/check-migrations.mjs', 'utf8')
    expect(source).toContain("'BEGIN READ ONLY'")
    expect(source).toContain('cleanup()')
    expect(source).not.toMatch(/\b(INSERT|UPDATE|DELETE|ALTER|CREATE|DROP)\s+(INTO|TABLE|FROM)?\s*\w+\s*\(/)
  })
})
