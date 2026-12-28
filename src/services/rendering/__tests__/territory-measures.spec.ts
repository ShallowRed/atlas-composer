import { describe, expect, it } from 'vitest'
import { readAtlasConfig, readAtlasContours, readCompositeSources } from '@/__tests__/test-utils'
import { computeScaleRatios } from '@/core/examples'
import { presenceOf } from '@/core/measures'
import { unclippedPresetProjections } from '@/services/rendering/preset-frames'
import { measureTerritories } from '@/services/rendering/territory-measures'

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
    const scalesOf = ({ frames }: typeof reference) => frames.map(({ pixelsPerKm }) => pixelsPerKm / reference.frames[0]!.pixelsPerKm)
    const ratioIn = (frameCode: string, code: string) => {
      const entries = computeScaleRatios(new Map([[reference.code, projections.get(reference.frames[0]!.code)!], [code, projections.get(frameCode)!]]), contours)
      const ratioOf = (wanted: string) => entries.find(entry => entry.code === wanted)!.ratio
      return ratioOf(code) / ratioOf(reference.code)
    }

    expect(territories.flatMap(({ codes }) => codes).sort()).toEqual(readAtlasConfig<{ territories: { code: string }[] }>(atlasId).territories.map(({ code }) => code).sort())
    for (const territory of territories) {
      expect(territory.shownShare).toBeGreaterThanOrEqual(0)
      expect(territory.shownShare).toBeLessThanOrEqual(1)
      expect(territory.frames.length > 0, territory.code).toBe(presenceOf(territory.shownShare) !== 'missing')
      if (territory !== reference) {
        const scales = scalesOf(territory)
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

  it('measures a territory on the map of a zone and in the inset that enlarges its main island', () => {
    const pacific = measuresOf('pacific-adjusted')
    const { frames: [inset, ocean] } = pacific.territory('FR-PF')

    expect(pacific.referenceCode).toBe('PG')
    expect(pacific.territory('PG').frames.map(({ code }) => code)).toEqual(['ZZ-1'])
    expect([inset!.code, ocean!.code]).toEqual(['ZZ-17', 'ZZ-1'])
    expect(inset!.pixelsPerKm / ocean!.pixelsPerKm).toBeCloseTo(14.3, 1)
    expect(ocean!.part).toBeUndefined()
    expect(inset!.part).toBeDefined()
    expect(pacific.territory('FR-PF').shownShare).toBeCloseTo(1, 2)
    expect(measuresOf('france-inhabited-adjusted').territory('FR-PF').frames.map(({ part }) => part)).toEqual([undefined, undefined])
  })

  it('measures the part shown over the area of all the islands, by the frame that shows the most of each', () => {
    expect(measuresOf('france-inhabited-equal').territory('FR-PF').shownShare).toBeCloseTo(0.687, 2)
    expect(measuresOf('japan-adjusted').territory('JP-RYU').shownShare).toBeCloseTo(0.962, 2)
  })
})
