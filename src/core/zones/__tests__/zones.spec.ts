import type { GeoBounds } from '@atlas-composer/specification'
import { geoArea, geoContains } from 'd3-geo'
import { describe, expect, it } from 'vitest'
import { boxPolygon, boxRects, isZoneCode, isZoneLargeEnough, nextZoneCode, normalizeBox, proposedZone, zoneCode } from '@/core/zones'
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

  it('splits a box across the antimeridian in two boxes of the drawing', () => {
    expect(boxRects(ALPS)).toEqual([ALPS])
    expect(boxRects([[177, -21], [-178, -12]])).toEqual([[[177, -21], [180, -12]], [[-180, -21], [-178, -12]]])
  })
})
