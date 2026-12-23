import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import { describe, expect, it } from 'vitest'
import { readAtlasContours, readCompositeSources, withEmptyFrame } from '@/__tests__/test-utils'
import { renderGlobeFootprint } from '@/services/rendering/globe-footprint'

function presetConfig(presetId: string): CompositeProjectionConfig {
  return readCompositeSources().find(source => source.presetId === presetId)!.config
}

describe('renderGlobeFootprint', () => {
  const worldCountries = readAtlasContours('world')

  it('uses clipped rotated Mercator for antimeridian regional atlases so world SVG path stays compact', () => {
    const fijiScene = renderGlobeFootprint(presetConfig('fiji-adjusted'), worldCountries, new Map([['FJ-MAIN', 'Main islands']]))

    expect(fijiScene.isGlobal).toBe(false)
    expect(fijiScene.spherePath).toBe('')
    expect(fijiScene.antimeridianPath.length).toBeGreaterThan(0)
    expect(fijiScene.boxes).toHaveLength(3)
    expect(fijiScene.worldPath.length).toBeGreaterThan(0)
    expect(fijiScene.worldPath.length).toBeLessThan(30_000)

    const nzScene = renderGlobeFootprint(presetConfig('new-zealand-adjusted'), worldCountries, new Map())
    expect(nzScene.isGlobal).toBe(false)
    expect(nzScene.boxes).toHaveLength(2)
    expect(nzScene.worldPath.length).toBeLessThan(60_000)
  })

  it('uses global Natural Earth for trans-oceanic atlases, excludes an empty frame and merges duplicate FR-PF bounds', () => {
    const franceScene = renderGlobeFootprint(
      withEmptyFrame(presetConfig('france-inhabited-equal')),
      worldCountries,
      new Map(),
    )

    expect(franceScene.isGlobal).toBe(true)
    expect(franceScene.spherePath.length).toBeGreaterThan(0)
    expect(franceScene.antimeridianPath).toBe('')
    expect(franceScene.boxes.flatMap(box => box.codes)).not.toContain('FR-TF')
    for (const box of franceScene.boxes.filter(entry => entry.showLabel)) {
      expect(box.labelX).toBeGreaterThanOrEqual(8)
      expect(box.labelX).toBeLessThanOrEqual(franceScene.width - 8)
    }
    expect(franceScene.boxes.find(box => box.codes.includes('FR-MF'))?.showLabel).toBe(false)
    expect(franceScene.boxes.find(box => box.codes.includes('FR-BL'))?.showLabel).toBe(false)

    const labels = new Map([['FR-PF', 'Polynésie française'], ['FR-PF-2', 'Polynésie française (îles éloignées)']])
    const sharedBounds = renderGlobeFootprint(presetConfig('france-inhabited-adjusted'), worldCountries, labels)
      .boxes
      .find(box => box.codes.includes('FR-PF'))
    expect(sharedBounds?.codes).toEqual(['FR-PF', 'FR-PF-2'])
    expect(sharedBounds?.label).toBe('Polynésie française')

    const europeScene = renderGlobeFootprint(presetConfig('europe-adjusted-west'), worldCountries, new Map([['ZZ-1', 'Europe']]))
    expect(europeScene.isGlobal).toBe(true)
    expect(europeScene.boxes.find(box => box.codes.includes('ZZ-1'))?.label).toBe('Europe')
  })
})
