import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { GeoStream, GeoStreamWrapper } from 'd3-geo'
import type { ScaleRatioEntry, TerritoryContours } from '@/core/examples'
import { describe, expect, it } from 'vitest'
import { readAtlasContours, readCompositeSources, withEmptyFrame } from '@/__tests__/test-utils'
import { computeScaleRatios } from '@/core/examples'
import { unclippedPresetProjections } from '@/services/rendering/preset-frames'

function presetConfig(presetId: string): CompositeProjectionConfig {
  return readCompositeSources().find(source => source.presetId === presetId)!.config
}

function unclippedSubProjections(presetId: string): Map<string, GeoStreamWrapper> {
  return unclippedPresetProjections(presetConfig(presetId))
}

function constantProjection(x: number, y: number): GeoStreamWrapper {
  return {
    stream: (output: GeoStream): GeoStream => ({
      point: () => output.point(x, y, 0),
      lineStart: () => output.lineStart(),
      lineEnd: () => output.lineEnd(),
      polygonStart: () => output.polygonStart(),
      polygonEnd: () => output.polygonEnd(),
    }),
  }
}

describe('computeScaleRatios', () => {
  it('assigns 1 to the smallest scale, omits an empty frame and preserves unclipped scale on france-inhabited-equal', () => {
    const contours = readAtlasContours('france')
    const ratios: ScaleRatioEntry[] = computeScaleRatios(unclippedPresetProjections(withEmptyFrame(presetConfig('france-inhabited-equal'))), contours)

    expect(ratios.map(entry => entry.code)).not.toContain('FR-TF')
    expect(ratios.at(-1)?.ratio).toBe(1)
    expect(ratios.every(entry => Number.isFinite(entry.ratio) && entry.ratio > 0)).toBe(true)
    expect(ratios.every((entry, index) => index === 0 || entry.ratio <= ratios[index - 1]!.ratio)).toBe(true)

    expect(ratios[0]!.ratio).toBeLessThan(1.25)
  })

  it('reveals wide scale distortion on france-inhabited-adjusted compared to france-inhabited-equal', () => {
    const contours = readAtlasContours('france')
    const equal = computeScaleRatios(unclippedSubProjections('france-inhabited-equal'), contours)
    const adjusted = computeScaleRatios(unclippedSubProjections('france-inhabited-adjusted'), contours)

    const equalSpread = equal[0]!.ratio / equal[equal.length - 1]!.ratio
    const adjustedSpread = adjusted[0]!.ratio / adjusted[adjusted.length - 1]!.ratio

    expect(equalSpread).toBeLessThan(1.25)
    expect(adjustedSpread).toBeGreaterThan(100)
  })

  it('drops zero-area geometries and degenerate projections', () => {
    const contours = readAtlasContours('france')
    const withEmpty: TerritoryContours = {
      type: 'FeatureCollection',
      features: [
        ...contours.features,
        { type: 'Feature', properties: { id: '250-EMPTY', code: 'EMPTY', iso: 'FRA' }, geometry: { type: 'MultiPolygon', coordinates: [] } },
      ],
    }
    const projections = unclippedSubProjections('france-departments-equal')
    projections.set('EMPTY', projections.get('FR-MET')!)
    projections.set('FR-GP', constantProjection(0, 0))
    projections.set('FR-MQ', constantProjection(Number.NaN, Number.NaN))

    const ratios = computeScaleRatios(projections, withEmpty)
    const codes = ratios.map(entry => entry.code)

    expect(codes).toContain('FR-MET')
    expect(codes).not.toContain('EMPTY')
    expect(codes).not.toContain('FR-GP')
    expect(codes).not.toContain('FR-MQ')
  })
})
