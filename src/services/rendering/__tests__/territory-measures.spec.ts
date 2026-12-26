import { geoPath } from 'd3-geo'
import { describe, expect, it } from 'vitest'
import { readAtlasConfig, readAtlasContours, readCompositeSources } from '@/__tests__/test-utils'
import { computeScaleRatios } from '@/core/examples'
import { presenceOf, scalesOf } from '@/core/measures'
import { unclippedPresetProjections } from '@/services/rendering/preset-frames'
import { measureTerritories, territoryOutline } from '@/services/rendering/territory-measures'

const presets = readCompositeSources().filter(({ presetId }) => presetId)

function measuresOf(presetId: string) {
  const { atlasId, config } = presets.find(preset => preset.presetId === presetId)!
  const { territories, ...measures } = measureTerritories(config, readAtlasContours(atlasId, '10m'))
  return { ...measures, territories, territory: (code: string) => territories.find(({ codes }) => codes.includes(code))! }
}

describe('measureTerritories', () => {
  it.each(presets)('measures each territory of the atlas once on $presetId, with the scales of computeScaleRatios', ({ atlasId, config }) => {
    const contours = readAtlasContours(atlasId, '10m')
    const { territories, referenceCode } = measureTerritories(config, contours)
    const reference = territories.find(({ code }) => code === referenceCode)!
    const projections = unclippedPresetProjections(config)
    const ratioIn = (frameCode: string, code: string) => computeScaleRatios(
      new Map([[reference.code, projections.get(reference.frames[0]!.code)!], [code, projections.get(frameCode)!]]),
      contours,
      reference.code,
    ).find(ratio => ratio.code === code)!.ratio

    expect(territories.flatMap(({ codes }) => codes).sort()).toEqual(readAtlasConfig<{ territories: { code: string }[] }>(atlasId).territories.map(({ code }) => code).sort())
    expect(scalesOf(reference, reference)[0]).toBe(1)
    for (const territory of territories) {
      expect(territory.shownShare).toBeGreaterThanOrEqual(0)
      expect(territory.shownShare).toBeLessThanOrEqual(1)
      expect(territory.frames.length > 0, territory.code).toBe(presenceOf(territory.shownShare) !== 'missing')
      if (territory !== reference) {
        const scales = scalesOf(territory, reference)
        territory.frames.forEach((frame, index) => expect(scales[index]! ** 2, `${territory.code} in ${frame.code}`).toBeCloseTo(ratioIn(frame.code, territory.code), 6))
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

  it('measures a territory on the map of a zone and in the inset that enlarges its main island, whose outline it keeps apart', () => {
    const pacific = measuresOf('pacific-adjusted')
    const { frames: [inset, ocean] } = pacific.territory('FR-PF')
    const polynesia = readAtlasContours('pacific', '10m').features.find(({ properties }) => properties.code === 'FR-PF')!
    const widthOf = ({ extent: [[x0], [x1]] }: ReturnType<typeof territoryOutline>) => x1 - x0

    expect(pacific.referenceCode).toBe('PG')
    expect(pacific.territory('PG').frames.map(({ code }) => code)).toEqual(['ZZ-1'])
    expect([inset!.code, ocean!.code]).toEqual(['ZZ-17', 'ZZ-1'])
    expect(inset!.pixelsPerKm / ocean!.pixelsPerKm).toBeCloseTo(14.3, 1)
    expect(ocean!.part).toBeUndefined()
    expect(pacific.territory('FR-PF').shownShare).toBeCloseTo(1, 2)
    expect(widthOf(territoryOutline(polynesia))).toBeGreaterThan(1500)
    expect(widthOf(territoryOutline(polynesia, inset!.part))).toBeLessThan(100)
    expect(measuresOf('france-inhabited-adjusted').territory('FR-PF').frames.map(({ part }) => part)).toEqual([undefined, undefined])
  })

  it('places a territory at the center of the islands that an inset enlarges', () => {
    const { config } = presets.find(({ presetId }) => presetId === 'pacific-adjusted')!
    const { frames: [inset] } = measuresOf('pacific-adjusted').territory('MH')
    const marshall = readAtlasContours('pacific', '10m').features.find(({ properties }) => properties.code === 'MH')!
    const { coordinates } = marshall.geometry as GeoJSON.MultiPolygon
    const [x, y] = geoPath(unclippedPresetProjections(config).get(inset!.code)!)
      .centroid({ type: 'MultiPolygon', coordinates: inset!.part!.map(index => coordinates[index]!) })

    expect(Math.hypot(inset!.anchor[0] - x, inset!.anchor[1] - y)).toBeLessThan(1)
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
