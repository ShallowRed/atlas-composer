import type { GeoBounds } from '@atlas-composer/specification'
import { geoArea, geoContains } from 'd3-geo'
import { describe, expect, it } from 'vitest'
import { boxOutline, boxPolygon, boxRects, clipToBounds, drawingOrder, formatGeoBounds, insetsShowing, isInsetOf, isZoneCode, isZoneLargeEnough, nextZoneCode, normalizeBox, proposedZone, WORLD_BOX, zoneCode, zonePrecedes } from '@/core/zones'
import { createTerritoryCode } from '@/types/branded'

const ALPS: GeoBounds = [[5, 43.5], [16, 48.5]]
const entriesOf = (...codes: string[]) => codes.map(code => ({ code: createTerritoryCode(code) }))

describe('zone codes', () => {
  it('recognizes the codes ZZ-<n> only', () => {
    expect(['ZZ-1', 'ZZ-12'].map(isZoneCode)).toEqual([true, true])
    expect(['ZZ', 'ZZ-0', 'ZZ-01', 'ZZ-A', 'FR-ZZ-1', 'FR-MET'].map(isZoneCode)).toEqual([false, false, false, false, false, false])
  })

  it('gives ZZ-1 without zone, then one more than the largest number', () => {
    expect(nextZoneCode([])).toBe(zoneCode(1))
    expect(nextZoneCode(entriesOf('FR-MET', 'ZZ-1'))).toBe('ZZ-2')
    // A removed number comes back only when no larger number remains
    expect(nextZoneCode(entriesOf('ZZ-1', 'ZZ-3'))).toBe('ZZ-4')
    // The zones of an imported file count
    expect(nextZoneCode(entriesOf('FR-MET', 'ZZ-5'))).toBe('ZZ-6')
  })
})

describe('zone boxes', () => {
  it('orders, bounds and rounds a box to the hundredth of a degree', () => {
    expect(normalizeBox([[16.004, 48.512], [5, 43.5]])).toEqual([[5, 43.5], [16, 48.51]])
    expect(normalizeBox([[-200, -95], [10, 95]])).toEqual([[-180, -90], [10, 90]])
  })

  it('refuses a side under 0.2 degree', () => {
    expect(isZoneLargeEnough(ALPS)).toBe(true)
    expect(isZoneLargeEnough([[5, 43.5], [5.1, 48.5]])).toBe(false)
    expect(isZoneLargeEnough([[5, 43.5], [16, 43.6]])).toBe(false)
  })

  it('draws the box as a polygon that holds its inside and covers less than a hemisphere', () => {
    const polygon = boxPolygon(ALPS)

    expect(geoContains(polygon, [10, 46])).toBe(true)
    expect(geoContains(polygon, [20, 46])).toBe(false)
    expect(geoArea(polygon)).toBeLessThan(2 * Math.PI)
  })

  it('proposes a zone with its box, its center, its latitudes and a frame on its shape', () => {
    const entry = { code: zoneCode(1), name: { en: 'Alps' }, bounds: ALPS }

    expect(proposedZone(entry)).toMatchObject({ code: 'ZZ-1', name: { en: 'Alps' }, bounds: ALPS, center: [10.5, 46], band: [43.5, 48.5], frameFitsShape: true })
  })

  it('proposes the main map with the whole world as bounds, centered on the box traced for it', () => {
    const proposed = proposedZone({ code: zoneCode(1), name: 'Alps', bounds: ALPS }, true)

    expect(proposed).toMatchObject({ bounds: WORLD_BOX, traced: ALPS, center: [10.5, 46], band: [43.5, 48.5] })
    expect(proposed.frameFitsShape).toBeUndefined()
    // An entry that is the main map stays so, and gets its box back
    expect(proposedZone({ code: zoneCode(1), name: 'Alps', bounds: WORLD_BOX, traced: ALPS })).toMatchObject({ bounds: WORLD_BOX, traced: ALPS })
    expect(proposedZone({ code: zoneCode(1), name: 'Alps', bounds: WORLD_BOX, traced: ALPS }, false)).toMatchObject({ bounds: ALPS, frameFitsShape: true })
  })

  it('splits a box across the antimeridian in two boxes of the drawing', () => {
    expect(boxRects(ALPS)).toEqual([ALPS])
    expect(boxRects([[177, -21], [-178, -12]])).toEqual([[[177, -21], [180, -12]], [[-180, -21], [-178, -12]]])
  })
})

describe('zonePrecedes', () => {
  const CARIBBEAN = { bounds: [[-90, 7], [-58, 28]] as GeoBounds }
  const GUADELOUPE = { bounds: [[-62, 15.8], [-61, 16.6]] as GeoBounds }
  const mainMap = ({ bounds }: { bounds: GeoBounds }) => ({ bounds: WORLD_BOX, traced: bounds })

  it('puts a zone before a zone that contains it, and leaves apart boxes side by side', () => {
    expect(zonePrecedes(GUADELOUPE, CARIBBEAN)).toBe(true)
    expect(zonePrecedes(CARIBBEAN, GUADELOUPE)).toBe(false)
    expect(zonePrecedes({ bounds: ALPS }, CARIBBEAN)).toBe(false)
  })

  it('puts an inset before the main map, and after it a zone that locates it', () => {
    expect(zonePrecedes(GUADELOUPE, mainMap(CARIBBEAN))).toBe(true)
    expect(zonePrecedes({ bounds: ALPS }, mainMap(GUADELOUPE))).toBe(true)
    expect(zonePrecedes(CARIBBEAN, mainMap(GUADELOUPE))).toBe(false)
    expect(zonePrecedes({ bounds: WORLD_BOX }, mainMap(GUADELOUPE))).toBe(false)
  })

  it('compares a box across the antimeridian by its two parts', () => {
    const fiji = { bounds: [[177, -21], [-178, -12]] as GeoBounds }

    expect(zonePrecedes({ bounds: [[178, -18], [179, -17]] }, fiji)).toBe(true)
    expect(zonePrecedes({ bounds: [[-60, -18], [-50, -17]] }, fiji)).toBe(false)
    expect(zonePrecedes(fiji, { bounds: WORLD_BOX })).toBe(true)
  })

  it('leaves apart a zone without box', () => {
    expect(zonePrecedes({}, CARIBBEAN)).toBe(false)
    expect(zonePrecedes(CARIBBEAN, {})).toBe(false)
  })
})

describe('insets', () => {
  const FRANCE = { code: createTerritoryCode('FR-MET'), bounds: [[-6.5, 41], [10, 51.1]] as GeoBounds }
  const PARIS_REGION = { code: zoneCode(1), bounds: [[1.45, 48.12], [3.56, 49.24]] as GeoBounds }

  it('takes a zone as an inset of each entry whose larger bounds contain it', () => {
    const northernFrance = { code: zoneCode(2), bounds: [[-2, 47], [8, 51]] as GeoBounds }

    expect(isInsetOf(PARIS_REGION, FRANCE)).toBe(true)
    expect(isInsetOf(PARIS_REGION, northernFrance)).toBe(true)
    expect(isInsetOf(northernFrance, PARIS_REGION)).toBe(false)
    expect(isInsetOf({ code: zoneCode(3), bounds: ALPS }, FRANCE)).toBe(false)
    expect(isInsetOf({ code: zoneCode(3), bounds: FRANCE.bounds }, FRANCE)).toBe(false)
    expect(isInsetOf({ code: zoneCode(3) }, FRANCE)).toBe(false)
  })

  it('takes no territory as an inset', () => {
    expect(isInsetOf({ code: createTerritoryCode('MC'), bounds: [[7.4, 43.7], [7.5, 43.8]] }, FRANCE)).toBe(false)
  })

  it('gives the insets that show a part of a territory, also those of a neighbor', () => {
    const japan = { code: createTerritoryCode('JP-MAIN'), bounds: [[128.5, 30.2], [142.1, 41.6]] as GeoBounds }
    const hokkaido = { code: createTerritoryCode('JP-01'), bounds: [[139.3, 41.4], [145.9, 45.6]] as GeoBounds }
    const strait = { code: zoneCode(1), bounds: [[139.5, 40.4], [141.6, 41.6]] as GeoBounds }
    const apart = { code: zoneCode(2), bounds: [[0, 0], [150, 60]] as GeoBounds }
    const entries = [strait, apart, japan, hokkaido]

    expect(insetsShowing(japan.bounds, entries)).toEqual([strait])
    expect(insetsShowing(hokkaido.bounds, entries)).toEqual([strait])
    expect(insetsShowing(FRANCE.bounds, entries)).toEqual([])
    expect(insetsShowing(undefined, entries)).toEqual([])
  })
})

describe('clipToBounds', () => {
  const BOUNDS: GeoBounds = [[-6.514, 41.006], [10.337, 51.1]]

  it('keeps the part of a box inside the bounds of a map, rounded inward', () => {
    const clipped = clipToBounds([[-9, 47.123], [2.349, 60]], BOUNDS)!

    expect(clipped).toEqual([[-6.51, 47.13], [2.34, 51.1]])
    expect(isInsetOf({ code: zoneCode(1), bounds: clipped }, { code: createTerritoryCode('FR-MET'), bounds: BOUNDS })).toBe(true)
  })

  it('keeps the part on the side of the box of bounds across the antimeridian', () => {
    expect(clipToBounds([[-180, -18], [-179, -16]], [[177, -21], [-178, -12]])).toEqual([[-180, -18], [-179, -16]])
  })

  it('gives nothing for the whole map, a box apart or a zone too small', () => {
    expect(clipToBounds(WORLD_BOX, ALPS)).toBeNull()
    expect(clipToBounds([[20, 45], [22, 47]], ALPS)).toBeNull()
    expect(clipToBounds([[15.9, 45], [22, 47]], ALPS)).toBeNull()
  })
})

describe('drawingOrder', () => {
  it('draws the zones of the whole world, then the other zones from the last entry, then the territories in their order', () => {
    const entries = [
      { code: zoneCode(1), bounds: ALPS },
      { code: zoneCode(2), bounds: [[0, 40], [20, 50]] as GeoBounds },
      { code: zoneCode(3), bounds: WORLD_BOX },
      { code: createTerritoryCode('FR-MET'), bounds: [[-6.5, 41], [10, 51.1]] as GeoBounds },
      { code: createTerritoryCode('FR-GP') },
    ]

    expect(drawingOrder(entries, entry => entry).map(({ code }) => code)).toEqual(['ZZ-3', 'ZZ-2', 'ZZ-1', 'FR-MET', 'FR-GP'])
  })

  it('draws the zones traced on a territory last, each after the zones that contain it', () => {
    const entries = [
      { code: zoneCode(3), bounds: [[2.2, 48.8], [2.5, 49]] as GeoBounds },
      { code: zoneCode(1), bounds: [[1.45, 48.12], [3.56, 49.24]] as GeoBounds },
      { code: zoneCode(2), bounds: ALPS },
      { code: createTerritoryCode('FR-MET'), bounds: [[-6.5, 41], [10, 51.1]] as GeoBounds },
      { code: createTerritoryCode('FR-GP') },
    ]

    expect(drawingOrder(entries, entry => entry).map(({ code }) => code)).toEqual(['ZZ-2', 'FR-MET', 'FR-GP', 'ZZ-1', 'ZZ-3'])
  })
})

describe('boxOutline', () => {
  it('closes the line of a box, which goes on past 180 degrees across the antimeridian', () => {
    const { coordinates } = boxOutline([[177, -21], [-178, -12]])

    expect(coordinates[0]).toEqual(coordinates.at(-1))
    expect(Math.max(...coordinates.map(([lon]) => lon!))).toBe(182)
  })
})

describe('formatGeoBounds', () => {
  const EN = { north: 'N', south: 'S', east: 'E', west: 'W' }
  const FR = { north: 'N', south: 'S', east: 'E', west: 'O' }

  it('formats cardinal bounds in English and French with localized decimals', () => {
    expect(formatGeoBounds([[-5, 41], [10, 51]], 'en', EN)).toBe('5° W – 10° E · 41° N – 51° N')
    expect(formatGeoBounds([[-5, 41], [10, 51]], 'fr', FR)).toBe('5° O – 10° E · 41° N – 51° N')
    expect(formatGeoBounds(ALPS, 'en', EN)).toBe('5° E – 16° E · 43.5° N – 48.5° N')
    expect(formatGeoBounds(ALPS, 'fr', FR)).toBe('5° E – 16° E · 43,5° N – 48,5° N')
  })

  it('omits the hemisphere letter at zero and rounds near-zero negative values cleanly', () => {
    expect(formatGeoBounds([[-0.04, 0], [10.04, 20]], 'en', EN)).toBe('0° – 10° E · 0° – 20° N')
  })

  it('formats southern hemisphere, antimeridian and whole-world bounds', () => {
    expect(formatGeoBounds([[177, -21], [-178, -12]], 'en', EN)).toBe('177° E – 178° W · 21° S – 12° S')
    expect(formatGeoBounds(WORLD_BOX, 'en', EN)).toBe('180° W – 180° E · 90° S – 90° N')
  })
})
