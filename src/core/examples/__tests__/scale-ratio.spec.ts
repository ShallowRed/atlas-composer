import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { GeoStream, GeoStreamWrapper } from 'd3-geo'
import type { ScaleRatioEntry, TerritoryContours } from '@/core/examples'
import type { Extent } from '@/core/frames'
import { describe, expect, it } from 'vitest'
import { readAtlasContours, readCompositeSources } from '@/__tests__/test-utils'
import { computeScaleRatios } from '@/core/examples'
import { clampExtent, hasNonEmptyExtent } from '@/core/frames'
import { projectionLoader } from '@/services/rendering/preset-frames'

function unclippedSubProjections(presetId: string): Map<string, GeoStreamWrapper> {
  const config: CompositeProjectionConfig = readCompositeSources().find(source => source.presetId === presetId)!.config
  const { width, height } = config.canvasDimensions
  const subProjections = projectionLoader().createSubProjections(config, { scale: config.referenceScale, translate: [width / 2, height / 2] })
  const unclipped = new Map<string, GeoStreamWrapper>()

  for (const [code, sub] of subProjections) {
    const rawExtent = (sub.clipExtent?.() ?? [[0, 0], [width, height]]) as Extent
    if (!hasNonEmptyExtent(clampExtent(rawExtent, config.canvasDimensions))) {
      continue
    }
    sub.clipExtent?.(null)
    unclipped.set(code, sub)
  }
  return unclipped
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
  it('assigns 1 to FR-MET, omits empty FR-TF and preserves unclipped scale on france-proportional', () => {
    const contours = readAtlasContours('france')
    const ratios: ScaleRatioEntry[] = computeScaleRatios(unclippedSubProjections('france-proportional'), contours, 'FR-MET')

    expect(ratios.map(entry => entry.code)).not.toContain('FR-TF')
    expect(ratios.find(entry => entry.code === 'FR-MET')?.ratio).toBe(1)
    expect(ratios.every(entry => Number.isFinite(entry.ratio) && entry.ratio > 0)).toBe(true)
    expect(ratios.every((entry, index) => index === 0 || entry.ratio <= ratios[index - 1]!.ratio)).toBe(true)

    const polynesia = ratios.find(entry => entry.code === 'FR-PF')
    expect(polynesia?.ratio).toBeGreaterThan(0.95)
    expect(polynesia?.ratio).toBeLessThan(1.25)
  })

  it('reveals wide scale distortion on france-pseudo-d3cp compared to france-proportional', () => {
    const contours = readAtlasContours('france')
    const proportional = computeScaleRatios(unclippedSubProjections('france-proportional'), contours, 'FR-MET')
    const pseudoD3cp = computeScaleRatios(unclippedSubProjections('france-pseudo-d3cp'), contours, 'FR-MET')

    const proportionalSpread = proportional[0]!.ratio / proportional[proportional.length - 1]!.ratio
    const pseudoSpread = pseudoD3cp[0]!.ratio / pseudoD3cp[pseudoD3cp.length - 1]!.ratio

    expect(proportionalSpread).toBeLessThan(3)
    expect(pseudoSpread).toBeGreaterThan(100)
  })

  it('drops zero-area geometries and degenerate projections, and returns empty when the reference is invalid', () => {
    const contours = readAtlasContours('france')
    const withEmpty: TerritoryContours = {
      type: 'FeatureCollection',
      features: [
        ...contours.features,
        { type: 'Feature', properties: { code: 'EMPTY', iso: 'FRA' }, geometry: { type: 'MultiPolygon', coordinates: [] } },
      ],
    }
    const projections = unclippedSubProjections('france-standard')
    projections.set('EMPTY', projections.get('FR-MET')!)
    projections.set('FR-GP', constantProjection(0, 0))
    projections.set('FR-MQ', constantProjection(Number.NaN, Number.NaN))

    const ratios = computeScaleRatios(projections, withEmpty, 'FR-MET')
    const codes = ratios.map(entry => entry.code)

    expect(codes).toContain('FR-MET')
    expect(codes).not.toContain('EMPTY')
    expect(codes).not.toContain('FR-GP')
    expect(codes).not.toContain('FR-MQ')

    projections.set('FR-MET', constantProjection(0, 0))
    expect(computeScaleRatios(projections, withEmpty, 'FR-MET')).toEqual([])
    expect(computeScaleRatios(projections, withEmpty, 'UNKNOWN')).toEqual([])
  })
})
