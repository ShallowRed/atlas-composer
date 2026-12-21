import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { AtlasConfig } from '@/types/atlas'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DEFAULT_CANVAS_DIMENSIONS } from '@/core/projections/defaults'
import { err, ok } from '@/core/types/result'
import { createAtlasId } from '@/types/branded'
import { checkAtlasCompatibility, readCompositeConfig } from '../composite-config'

const config = {
  metadata: {
    atlasId: 'france',
    atlasName: 'France',
    exportDate: '2025-10-10T12:00:00.000Z',
    createdWith: 'Atlas composer v1.0',
  },
} as CompositeProjectionConfig

describe('checkAtlasCompatibility', () => {
  it('should pass when atlas IDs match', () => {
    expect(checkAtlasCompatibility(config, createAtlasId('france'))).toEqual(ok(undefined))
  })

  it('should refuse a configuration of another atlas', () => {
    expect(checkAtlasCompatibility(config, createAtlasId('portugal')))
      .toEqual(err({ code: 'IMPORT_ATLAS_MISMATCH', importedAtlasId: 'france', currentAtlasId: 'portugal' }))
  })
})

describe('readCompositeConfig on the editor state', () => {
  const file = JSON.parse(readFileSync('packages/specification/__tests__/fixtures/valid/editor.json', 'utf8'))
  const context = { atlasConfig: { id: 'france' } as AtlasConfig, canvasDimensions: DEFAULT_CANVAS_DIMENSIONS }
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
