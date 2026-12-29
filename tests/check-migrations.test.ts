import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { fantasyOptions, relationshipIntentOptions, seekingProfileTypeOptions, bdsmRoleOptions } from '../lib/member-profile-types'
import { declaredSchema, expectedProfileChoices, productionDatabaseUrl } from '../scripts/check-migrations.mjs'

describe('release gate on database migrations', () => {
  it('covers every selectable profile choice in the production constraint audit', () => {
    const choices = new Map(expectedProfileChoices().map(({name, values}: {name:string, values:string[]}) => [name, values]))
    for (const [name, options] of [
      ['user_profiles_relationship_intents_check', [...relationshipIntentOptions, ...fantasyOptions]],
      ['user_profiles_seeking_profile_types_check', seekingProfileTypeOptions],
      ['user_profiles_bdsm_roles_check', bdsmRoleOptions]
    ] as const) {
      expect(choices.get(name)).toEqual(expect.arrayContaining(options.map(option => option.value)))
    }
  })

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
    expect(source).toContain("rmSync(dir, { recursive: true, force: true })")
    // The restricted account has no table privilege: information_schema would look empty to it.
    expect(source).not.toContain('information_schema.columns')
    expect(source).not.toMatch(/\b(INSERT|UPDATE|DELETE|ALTER|CREATE|DROP)\s+(INTO|TABLE|FROM)?\s*\w+\s*\(/)
  })

  it('prefers the restricted account, then falls back, and never repeats a command output', () => {
    const vercel = () => 'vercel-url'
    const bitwarden = () => 'bitwarden-url'
    expect(productionDatabaseUrl({ JOUG_SCHEMA_CHECK_DATABASE_URL: 'restricted', DATABASE_URL: 'full' }, { bitwarden, vercel })).toBe('restricted')
    expect(productionDatabaseUrl({ BWS_ACCESS_TOKEN: 'x' }, { bitwarden, vercel })).toBe('bitwarden-url')
    expect(productionDatabaseUrl({}, { bitwarden, vercel })).toBe('vercel-url')
    const broken = () => { throw Object.assign(new Error('x'), { status: 1, stderr: 'postgresql://user:secret@host login required' }) }
    const run = () => productionDatabaseUrl({ BWS_ACCESS_TOKEN: 'x' }, { bitwarden: broken, vercel: broken })
    expect(run).toThrow(/Bitwarden : accès refusé.*Vercel : accès refusé/)
    expect(run).not.toThrow(/secret@/)
  })
})
