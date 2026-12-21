import type { PresetIssue } from '@/core/types/errors'
import type { AtlasConfig } from '@/types/atlas'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { franceCompositionFile as validConfig } from '@/__tests__/test-utils'
import { DEFAULT_CANVAS_DIMENSIONS } from '@/core/projections/defaults'
import { err, ok } from '@/core/types/result'
import { readCompositeConfig, readCompositionFile } from '../composite-config'

const context = { atlasConfig: { id: 'france' } as AtlasConfig, canvasDimensions: DEFAULT_CANVAS_DIMENSIONS }

describe('readCompositionFile', () => {
  const read = (value: unknown) => readCompositionFile(value, context)

  function invalid(issue: PresetIssue) {
    return err({ code: 'IMPORT_INVALID', issues: [issue] })
  }

  it('reads a file of the atlas', () => {
    expect(read(validConfig)).toEqual(ok(validConfig))
  })

  it('refuses a file without version', () => {
    const { version: _version, ...config } = validConfig

    expect(read(config)).toEqual(invalid({ code: 'PRESET_SCHEMA_MISSING_FIELD', path: 'version' }))
  })

  it('refuses a file without metadata', () => {
    const { metadata: _metadata, ...config } = validConfig

    expect(read(config)).toEqual(invalid({ code: 'PRESET_SCHEMA_MISSING_FIELD', path: 'metadata' }))
  })

  it('refuses a file without territories', () => {
    expect(read({ ...validConfig, territories: [] })).toEqual(invalid({ code: 'PRESET_SCHEMA_INVALID_VALUE', path: 'territories' }))
  })

  it('refuses a version of another major', () => {
    expect(read({ ...validConfig, version: '2.0' })).toEqual(invalid({ code: 'PRESET_SCHEMA_VERSION_UNSUPPORTED', path: 'version' }))
  })

  it('refuses a territory without a required field', () => {
    const { code: _code, ...territory } = validConfig.territories[0]

    expect(read({ ...validConfig, territories: [territory] })).toEqual(invalid({ code: 'PRESET_SCHEMA_MISSING_FIELD', path: 'territories[0].code' }))
  })

  it('reads a file that names equal-earth', () => {
    const [territory] = validConfig.territories
    const config = { ...validConfig, territories: [{ ...territory, projection: { id: 'equal-earth', family: 'PSEUDOCYLINDRICAL', parameters: { rotate: [-2.5, 0, 0], scaleMultiplier: 1.0 } } }] }

    expect(read(config)).toEqual(ok(config))
  })

  it('refuses a projection unknown to the application', () => {
    const [territory] = validConfig.territories
    const config = { ...validConfig, territories: [{ ...territory, projection: { ...territory.projection, id: 'flat-earth' } }] }

    expect(read(config)).toEqual(invalid({ code: 'PRESET_PROJECTION_UNKNOWN', territory: 'FR-MET', projectionId: 'flat-earth' }))
  })

  it('refuses a projection unknown to the application on a territory without a text code', () => {
    const [territory] = validConfig.territories
    const config = { ...validConfig, territories: [{ ...territory, code: 42, projection: { ...territory.projection, id: 'flat-earth' } }] }

    expect(read(config)).toEqual(invalid({ code: 'PRESET_PROJECTION_UNKNOWN', territory: null, projectionId: 'flat-earth' }))
  })

  it('refuses a file of another atlas', () => {
    expect(readCompositionFile(validConfig, { ...context, atlasConfig: { id: 'portugal' } as AtlasConfig }))
      .toEqual(err({ code: 'IMPORT_ATLAS_MISMATCH', importedAtlasId: 'france', currentAtlasId: 'portugal' }))
  })
})

describe('readCompositeConfig on the editor state', () => {
  const file = JSON.parse(readFileSync('packages/specification/__tests__/fixtures/valid/editor.json', 'utf8'))
  const read = (raw: unknown) => readCompositeConfig(raw, context)

  it('reads the file of the format', () => {
    expect(read(file)).toEqual(ok(file))
  })

  it.each([
    ['editor.uncheckedTerritories', (raw: any) => raw.editor.uncheckedTerritories[0]],
    ['editor.reference.territories', (raw: any) => raw.editor.reference.territories[0]],
  ])('refuses a projection that the registry does not know in %s', (_list, territoryOf) => {
    const raw = structuredClone(file)
    territoryOf(raw).projection.id = 'flat-earth'

    expect(read(raw)).toEqual(err([{ code: 'PRESET_PROJECTION_UNKNOWN', territory: territoryOf(raw).code, projectionId: 'flat-earth' }]))
  })

  it.each([
    ['editor.uncheckedTerritories', (config: any) => config.editor.uncheckedTerritories[0]],
    ['editor.reference.territories', (config: any) => config.editor.reference.territories[0]],
  ])('converts focusLongitude and focusLatitude in %s as in the territories', (_list, territoryOf) => {
    const raw = structuredClone(file)
    const deprecated = { focusLongitude: -53, focusLatitude: 4, scaleMultiplier: 1 }
    territoryOf(raw).projection.parameters = deprecated
    raw.territories[0].projection.parameters = deprecated

    const result = read(raw)
    if (!result.ok) {
      throw new Error(JSON.stringify(result.error))
    }
    expect(territoryOf(result.value).projection.parameters).toEqual(result.value.territories[0].projection.parameters)
    expect(territoryOf(result.value).projection.parameters).not.toHaveProperty('focusLongitude')
  })

  it('gives an unknown arrangement and scale mode of the proposal its first option and drops an unknown reason', () => {
    const raw = structuredClone(file)
    raw.editor.proposal = { ...raw.editor.proposal, arrangement: 'insets-left', scaleMode: 'huge', reasons: { 'FR-GP': 'equatorial', 'FR-GF': 'tropical' } }

    const result = read(raw)

    expect(result.ok && result.value.editor?.proposal).toEqual({ ...file.editor.proposal, arrangement: 'insets-right', scaleMode: 'readable', reasons: { 'FR-GP': 'equatorial' } })
  })
})
