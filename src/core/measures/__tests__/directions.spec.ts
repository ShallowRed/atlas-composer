import type { TerritoryMeasure } from '@/core/measures'
import { describe, expect, it } from 'vitest'
import { canvasBearing, compassPoint, initialBearing, invertedPair } from '@/core/measures/directions'

function measure(code: string, areaKm2: number, scale: number, shownShare = 1): TerritoryMeasure {
  return { code, codes: [code], areaKm2, centroid: [0, 0], shownShare, frames: [{ code, pixelsPerKm: scale, anchor: [0, 0] }] }
}

describe('directions', () => {
  it('follows the great circle, which leaves Paris for Tokyo toward the north-east', () => {
    expect(compassPoint(initialBearing([0, 0], [10, 0]))).toBe('e')
    expect(compassPoint(initialBearing([0, 0], [0, -10]))).toBe('s')
    expect(initialBearing([2.35, 48.86], [139.69, 35.69])).toBeCloseTo(33.4, 0)
  })

  it('reads the direction on the canvas, whose vertical axis goes down', () => {
    expect(compassPoint(canvasBearing([10, 10], [10, 0]))).toBe('n')
    expect(compassPoint(canvasBearing([10, 10], [0, 20]))).toBe('sw')
  })
})

describe('invertedPair', () => {
  const reference = measure('REF', 1000, 1)

  it('finds the pair whose order of size the map inverts the most', () => {
    const pair = invertedPair([reference, measure('SMALL', 100, 5), measure('SMALLER', 50, 2)], reference)!

    expect([pair.larger.code, pair.smaller.code]).toEqual(['REF', 'SMALL'])
    expect(pair.onGround).toBeCloseTo(10)
    expect(pair.onMap).toBeCloseTo(2.5)
  })

  it('gives none for a map that keeps the order, nor for a territory cut by its frame or drawn twice', () => {
    const twice = measure('TWICE', 100, 5)
    expect(invertedPair([reference, measure('SMALL', 100, 1.1)], reference)).toBeNull()
    expect(invertedPair([reference, measure('CUT', 100, 5, 0.9)], reference)).toBeNull()
    expect(invertedPair([reference, { ...twice, frames: [...twice.frames, ...twice.frames] }], reference)).toBeNull()
  })
})
