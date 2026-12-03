import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { fantasyOptions, relationshipIntentOptions, seekingProfileTypeOptions, bdsmRoleOptions } from '../lib/member-profile-types'
import { declaredSchema, expectedProfileChoices } from '../scripts/check-migrations.mjs'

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
    expect(source).toContain('cleanup()')
    expect(source).not.toMatch(/\b(INSERT|UPDATE|DELETE|ALTER|CREATE|DROP)\s+(INTO|TABLE|FROM)?\s*\w+\s*\(/)
  })
})
