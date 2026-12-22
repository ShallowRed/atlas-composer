import { existsSync, readdirSync, readFileSync } from 'node:fs'
import Ajv from 'ajv'
import { describe, expect, it, vi } from 'vitest'
import { catalog, getDefaultPreset, getPreset, getPresetMetadata, getPresetPath, listAtlases, listPresets, listRegions } from '../src'

// A former identifier to try
vi.mock('../../../configs/atlas-registry.json', async (importOriginal) => {
  const { default: registry } = structuredClone(await importOriginal<{ default: { atlases: { presets: { id: string, formerIds?: string[] }[] }[] } }>())
  registry.atlases.flatMap(({ presets }) => presets).find(({ id }) => id === 'france-standard')!.formerIds = ['france-former']
  return { default: registry }
})

function readJson(path: string) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

const registry = readJson('configs/atlas-registry.json')

describe('atlas catalog', () => {
  it('has an entry for each atlas of the registry, with the path of its configuration', () => {
    expect(Object.values(catalog.atlases)).toEqual(registry.atlases.map((atlas: { id: string, group: string, name: { en: string } }) => ({
      id: atlas.id,
      name: atlas.name.en,
      group: atlas.group,
      path: `atlases/${atlas.id}.json`,
    })))
  })

  const dist = 'packages/preset-library/dist'

  // pnpm check builds the packages before the tests
  it.skipIf(!existsSync(`${dist}/atlases`))('publishes a configuration of each atlas that passes the published schema', () => {
    const ajv = new Ajv({ allErrors: true, strict: false })
    const validate = ajv.compile(readJson(`${dist}/schemas/atlas.schema.json`))
    const files = readdirSync(`${dist}/atlases`).sort()

    expect(files).toEqual(registry.atlases.map((atlas: { id: string }) => `${atlas.id}.json`).sort())
    for (const file of files) {
      expect(validate(readJson(`${dist}/atlases/${file}`)), `${file}: ${ajv.errorsText(validate.errors)}`).toBe(true)
    }
  })

  it('lists the atlases in alphabetical order and in the order of the registry', () => {
    expect(listAtlases()).toEqual([...listRegions()].sort())
    expect(listRegions()).toEqual(registry.atlases.map((atlas: { id: string }) => atlas.id))
  })
})

describe('preset catalog', () => {
  it('has an entry for each preset of the registry', () => {
    const presetCount = registry.atlases.reduce((count: number, atlas: { presets: unknown[] }) => count + atlas.presets.length, 0)

    expect(Object.keys(catalog.presets)).toHaveLength(presetCount)
  })

  it('lists every preset without options', () => {
    expect(listPresets()).toEqual(Object.values(catalog.presets))
  })

  it('tags the default preset of an atlas only', () => {
    expect(getPresetMetadata('france-pseudo-d3cp')?.tags).toEqual(['default'])
    expect(getPresetMetadata('france-standard')?.tags).toEqual([])
  })

  it.each(['constructor', '__proto__', 'hasOwnProperty'])('returns no preset for %s, a member of Object.prototype', (id) => {
    expect(getPresetMetadata(id)).toBeUndefined()
  })

  it('returns the default preset of the registry', () => {
    expect(getDefaultPreset('france')?.id).toBe('france-pseudo-d3cp')
  })

  it('takes the English name of the registry', () => {
    expect(getPresetMetadata('france-standard')?.name).toBe('NSP composite')
  })

  it('gives the rank and the date of the latest revision', () => {
    for (const { id, revisions } of registry.atlases.flatMap((atlas: { presets: { id: string, revisions: { date: string }[] }[] }) => atlas.presets)) {
      expect(getPresetMetadata(id)).toMatchObject({ revision: revisions.length, revisedOn: revisions.at(-1)!.date })
    }
  })

  it.each(Object.entries(readJson('packages/preset-library/__tests__/fixtures/published-ids.json') as Record<string, string>))('opens %s, an identifier already published, as %s', async (published, current) => {
    expect(getPresetMetadata(published)).toBe(catalog.presets[current])
    expect(getPresetPath(published)).toBe(`${catalog.presets[current]!.atlasId}/${current}.json`)
    expect(await getPreset(published)).toEqual(readJson(`configs/presets/${getPresetPath(published)}`))
  })

  it('has each identifier of the registry among the published ones', () => {
    expect(Object.keys(readJson('packages/preset-library/__tests__/fixtures/published-ids.json'))).toEqual(expect.arrayContaining(Object.keys(catalog.presets)))
  })

  it('opens a preset by a former identifier, and lists it under its own only', async () => {
    expect(getPresetMetadata('france-former')).toBe(catalog.presets['france-standard'])
    expect(getPresetPath('france-former')).toBe('france/france-standard.json')
    expect(await getPreset('france-former')).toEqual(readJson('configs/presets/france/france-standard.json'))
    expect(listPresets().map(({ id }) => id)).not.toContain('france-former')
  })

  it('loads the file of a composite-custom preset', async () => {
    expect(await getPreset('france-standard')).toEqual(readJson('configs/presets/france/france-standard.json'))
  })
})
