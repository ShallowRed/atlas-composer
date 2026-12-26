import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import { describe, expect, it } from 'vitest'
import { readAtlasConfig, readAtlasContours, readCompositeSources } from '@/__tests__/test-utils'
import { computeScaleRatios } from '@/core/examples'
import { assignContoursToFrames } from '@/core/frames'
import { presenceOf, scalesOf } from '@/core/measures'
import { unclippedPresetProjections } from '@/services/rendering/preset-frames'
import { measureTerritories, territoryOutline } from '@/services/rendering/territory-measures'

const presets = readCompositeSources().filter(({ presetId }) => presetId)

function measuresOf(presetId: string) {
  const { atlasId, config } = presets.find(preset => preset.presetId === presetId)!
  const { territories, ...measures } = measureTerritories(config, readAtlasContours(atlasId, '10m'))
  return { ...measures, territories, territory: (code: string) => territories.find(({ codes }) => codes.includes(code))! }
}

function ratiosOf(config: CompositeProjectionConfig, atlasId: string, referenceCode: string) {
  const contours = readAtlasContours(atlasId, '10m')
  const projections = unclippedPresetProjections(config)
  const byTerritory = new Map(assignContoursToFrames(contours.features, config).flatMap(({ feature, frameCode }) => {
    const projection = projections.get(frameCode)
    return projection ? [[feature.properties.code, projection] as const] : []
  }))
  return new Map(computeScaleRatios(byTerritory, contours, referenceCode).map(({ code, ratio }) => [code, ratio]))
}

describe('measureTerritories', () => {
  it.each(presets)('measures each territory of the atlas once on $presetId, with the scales of computeScaleRatios', ({ atlasId, config }) => {
    const { territories, referenceCode } = measureTerritories(config, readAtlasContours(atlasId, '10m'))
    const reference = territories.find(({ code }) => code === referenceCode)!
    const ratios = ratiosOf(config, atlasId, referenceCode!)

    expect(territories.flatMap(({ codes }) => codes).sort()).toEqual(readAtlasConfig<{ territories: { code: string }[] }>(atlasId).territories.map(({ code }) => code).sort())
    expect(scalesOf(reference, reference)[0]).toBe(1)
    for (const territory of territories) {
      expect(territory.shownShare).toBeGreaterThanOrEqual(0)
      expect(territory.shownShare).toBeLessThanOrEqual(1)
      expect(territory.frames.length > 0, territory.code).toBe(presenceOf(territory.shownShare) !== 'missing')
      if (territory.codes.length === 1 && territory.frames.length === 1) {
        expect(scalesOf(territory, reference)[0]! ** 2, territory.code).toBeCloseTo(ratios.get(territory.code)!, 6)
      }
    }
  })

  it('takes the largest territory of the largest frame as the reference', () => {
    expect(measuresOf('europe-adjusted-west').referenceCode).toBe('FR')
    expect(measuresOf('france-inhabited-adjusted').referenceCode).toBe('FR-MET')
  })

  it('unites the two frames of French Polynesia, and tells the territories left out from those cut by their frame', () => {
    const france = measuresOf('france-inhabited-adjusted')
    const polynesia = france.territory('FR-PF-2')

    expect(polynesia.codes).toEqual(['FR-PF', 'FR-PF-2'])
    expect(polynesia.frames).toHaveLength(2)
    expect(polynesia.frames[0]!.pixelsPerKm).toBeGreaterThan(polynesia.frames[1]!.pixelsPerKm)
    expect(presenceOf(polynesia.shownShare)).toBe('shown')
    expect(presenceOf(france.territory('FR-TF').shownShare)).toBe('missing')
    expect(presenceOf(measuresOf('japan-adjusted').territory('JP-RYU').shownShare)).toBe('partial')
  })

  it('measures the part shown over the area of all the islands, by the frame that shows the most of each', () => {
    expect(measuresOf('france-inhabited-equal').territory('FR-PF').shownShare).toBeCloseTo(0.687, 2)
    expect(measuresOf('japan-adjusted').territory('JP-RYU').shownShare).toBeCloseTo(0.962, 2)
  })

  it('draws apart each territory that shares its frame with others', () => {
    const codesIn = (presetId: string) => measuresOf(presetId).gathered.filter(({ path }) => path !== '').map(({ code }) => code)

    expect(codesIn('europe-adjusted-west')).toEqual(expect.arrayContaining(['FR', 'DE', 'XK']))
    expect(codesIn('japan-claimed-adjusted').sort()).toEqual(['JP-01', 'JP-KUR', 'JP-MAIN'])
    expect(codesIn('france-inhabited-adjusted')).toEqual([])
  })
})

describe('territoryOutline', () => {
  it('draws a territory in kilometers around its centroid', () => {
    const corsicaAndMainland = readAtlasContours('france', '10m').features.find(({ properties }) => properties.code === 'FR-MET')!
    const { path, extent: [[x0, y0], [x1, y1]] } = territoryOutline(corsicaAndMainland)

    expect(path).toMatch(/^M/)
    expect(x1 - x0).toBeGreaterThan(900)
    expect(x1 - x0).toBeLessThan(1200)
    expect(y1 - y0).toBeGreaterThan(900)
    expect(y1 - y0).toBeLessThan(1200)
  })

  it('keeps the shape of the smallest islands', () => {
    const dokdo = readAtlasContours('japan', '10m').features.find(({ properties }) => properties.code === 'JP-DOK')!
    const { path, extent: [[x0], [x1]] } = territoryOutline(dokdo)

    expect(x1 - x0).toBeLessThan(1)
    expect(new Set(path.match(/-?[\d.]+/g)).size).toBeGreaterThan(20)
  })
})
