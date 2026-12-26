import type { TerritoryMeasure } from '@/core/measures'
import { describe, expect, it } from 'vitest'
import { distanceKm, mostRescaled, presenceOf, scalesOf } from '@/core/measures'

function measure(code: string, ...pixelsPerKm: number[]): TerritoryMeasure {
  return {
    code,
    codes: [code],
    areaKm2: 1,
    centroid: [0, 0],
    shownShare: pixelsPerKm.length > 0 ? 1 : 0,
    frames: pixelsPerKm.map((value, index) => ({ code: `${code}-${index}`, pixelsPerKm: value, anchor: [0, 0] })),
  }
}

describe('measures', () => {
  it('counts a territory as whole from 99 % of its area, and as left out up to 0.5 %', () => {
    expect([1, 0.99, 0.96, 0.006, 0.005, 0].map(presenceOf)).toEqual(['shown', 'shown', 'partial', 'partial', 'missing', 'missing'])
  })

  it('gives the scales relative to the largest scale of the reference', () => {
    const reference = measure('REF', 4, 2)

    expect(scalesOf(reference, reference)).toEqual([1, 0.5])
    expect(scalesOf(measure('A', 8), reference)).toEqual([2])
    expect(scalesOf(measure('B'), reference)).toEqual([])
    expect(scalesOf(reference, measure('B'))).toEqual([])
  })

  it('finds the territory whose scale is the farthest from the reference, enlarged or reduced', () => {
    const reference = measure('REF', 1)
    const reduced = measure('A', 0.1)

    expect(mostRescaled([reference, measure('B', 5), reduced, measure('C')], reference)).toBe(reduced)
    expect(mostRescaled([reference], reference)).toBe(reference)
  })

  it('measures a quarter of the equator', () => {
    expect(distanceKm([0, 0], [90, 0])).toBeCloseTo(10007.6, 0)
  })
})
