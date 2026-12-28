import { describe, expect, it } from 'vitest'
import { readAtlasContours, readCompositeSources } from '@/__tests__/test-utils'
import { mapPlacement, placeRect, sameScalePlacements, sharedInsetScale } from '@/core/atlas-views'
import { rectsOverlap } from '@/core/positioning'
import en from '@/i18n/locales/en.json'
import fr from '@/i18n/locales/fr.json'
import { atlasFrames, trueMap } from '@/services/rendering/atlas-views'
import { measureTerritories } from '@/services/rendering/territory-measures'

const presets = readCompositeSources().filter(({ presetId }) => presetId)
const STAGES = [{ width: 960, height: 600 }, { width: 350, height: 390 }]

function framesOf(presetId: string) {
  const { atlasId, config } = presets.find(preset => preset.presetId === presetId)!
  const contours = readAtlasContours(atlasId, '10m')
  const measures = measureTerritories(config, contours)
  return { frames: atlasFrames(config, contours, measures), contours, measures }
}

describe('atlasFrames', () => {
  it.each(presets)('draws at one scale, without overlaps, the frames of $presetId', ({ presetId }) => {
    const { frames, measures } = framesOf(presetId!)
    const unit = frames.find(({ isReference }) => isReference)!

    const isMoved = frames.some(({ scale }) => Math.abs(scale - 1) >= 0.08)

    for (const stage of STAGES) {
      const placements = sameScalePlacements(frames, stage, () => ({ width: 60, height: 30 }))
      for (const frame of frames) {
        expect(placements.get(frame.key)!.scale * frame.scale / (placements.get(unit.key)!.scale * unit.scale), frame.key).toBeCloseTo(1, 6)
      }
      const shown = frames.filter(({ enlarges }) => !enlarges).map(frame => placeRect(frame.content, placements.get(frame.key)!))
      expect(isMoved && shown.some((rect, index) => shown.slice(index + 1).some(other => rectsOverlap(rect, other)))).toBe(false)
    }

    // The sentences of the page name the reference with its article
    expect(fr.atlasPage.references).toHaveProperty([measures.referenceCode!])
    expect(en.atlasPage.references).toHaveProperty([measures.referenceCode!])
  })

  it('shrinks an inset into the part of the map that it enlarges, and keeps two frames that each show a part', () => {
    const { frames } = framesOf('pacific-adjusted')
    const ocean = frames.find(({ isReference }) => isReference)!
    const insets = frames.filter(frame => frame !== ocean)
    const placements = sameScalePlacements(frames, STAGES[0]!, () => ({ width: 0, height: 0 }))

    expect(sharedInsetScale(frames)).toBeCloseTo(14.3, 1)
    for (const { key, center, enlarges } of insets) {
      const inset = placements.get(key)!
      const map = placements.get(ocean.key)!
      expect(enlarges!.key).toBe(ocean.key)
      expect(center[0] * inset.scale + inset.x).toBeCloseTo(enlarges!.center[0] * map.scale + map.x, 4)
      expect(inset.opacity).toBe(0)
    }
    expect(framesOf('france-inhabited-equal').frames.filter(({ enlarges }) => enlarges)).toEqual([])
  })

  it('keeps the whole map on the stage', () => {
    const { frames } = framesOf('france-inhabited-adjusted')
    for (const stage of STAGES) {
      const placement = mapPlacement(frames, stage)
      for (const { rect } of frames) {
        const { left, top, right, bottom } = placeRect(rect, placement)
        expect(Math.min(left, top, stage.width - right, stage.height - bottom)).toBeGreaterThanOrEqual(0)
      }
    }
  })
})

describe('trueMap', () => {
  it.each(presets)('shows every territory of $presetId on the stage', ({ presetId }) => {
    const { contours, measures } = framesOf(presetId!)
    const map = trueMap(contours, measures, STAGES[0]!)

    for (const { code, centroid } of measures.territories) {
      const [x, y] = map.project(centroid)
      expect(x > 0 && x < 960 && y > 0 && y < 600, code).toBe(true)
    }
    expect(map.ways).toHaveLength(measures.territories.length - 1)
  })
})
