import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import { inExtent } from '@atlas-composer/projection-core'
import { describe, expect, it } from 'vitest'
import { readAtlasContours, readCompositeSources, withEmptyFrame } from '@/__tests__/test-utils'
import { renderProjInspection } from '@/services/rendering/proj-inspector'

const REGISTRY_PRESETS = readCompositeSources().filter(source => source.presetId !== undefined)

describe('renderProjInspection', () => {
  it.each(REGISTRY_PRESETS.map(source => [source.presetId!, source.atlasId, source.config] as const))(
    '%s produces in-frame samples, pixel coordinates and commands for every described territory',
    (_presetId, atlasId, config) => {
      const inspection = renderProjInspection(config, readAtlasContours(atlasId), new Map(), new Map())

      expect(inspection.scene.width).toBe(config.canvasDimensions.width)
      expect(inspection.scene.height).toBe(config.canvasDimensions.height)
      expect(inspection.territories.length).toBeGreaterThan(0)
      for (const territory of inspection.territories) {
        expect(territory.sample).not.toBeNull()
        expect(territory.pixel).not.toBeNull()
        expect(inExtent(territory.clipExtent, territory.pixel!)).toBe(true)
        expect(territory.commands?.ogr2ogr).toContain('ogr2ogr -s_srs EPSG:4326 -ct')
        expect(territory.commands?.ogr2ogr).toContain('+step +proj=axisswap +order=2,1')
      }
    },
  )

  it('reports emptyClipCodes, separates shared-frame territories and translates labels', () => {
    const source = REGISTRY_PRESETS.find(candidate => candidate.presetId === 'france-inhabited-equal')!
    const labels = new Map<string, string>([
      ['FR-TF', 'Terres australes et antarctiques françaises'],
      ['FR-MF', 'Saint-Martin'],
      ['FR-BL', 'Saint-Barthélemy'],
    ])
    const projectionLabels = new Map<string, string>([
      ['conic-conformal', 'Conique conforme'],
      ['mercator', 'Mercator'],
    ])

    const inspection = renderProjInspection(withEmptyFrame(source.config), readAtlasContours('france'), labels, projectionLabels)

    expect(inspection.emptyClipCodes).toEqual([
      { code: 'FR-TF', label: 'Terres australes et antarctiques françaises' },
    ])
    expect(inspection.territories.map(t => t.code)).not.toContain('FR-TF')
    expect(inspection.territories.find(t => t.code === 'FR-MF')?.label).toBe('Saint-Martin')
    expect(inspection.territories.find(t => t.code === 'FR-BL')?.label).toBe('Saint-Barthélemy')
    expect(inspection.territories.find(t => t.code === 'FR-MET')?.projectionName).toBe('Conique conforme')
  })

  it('forwards unsupported territories with localized labels when a conic has symmetric parallels', () => {
    const base = REGISTRY_PRESETS.find(candidate => candidate.presetId === 'france-departments-equal')!.config
    const config: CompositeProjectionConfig = structuredClone(base)
    config.territories[0]!.projection.parameters.parallels = [30, -30]

    const inspection = renderProjInspection(config, readAtlasContours('france'), new Map([['FR-MET', 'France métropolitaine']]), new Map())

    expect(inspection.unsupported).toEqual([
      { code: 'FR-MET', label: 'France métropolitaine', reason: 'symmetric-parallels' },
    ])
    expect(inspection.territories.map(t => t.code)).not.toContain('FR-MET')
  })
})
