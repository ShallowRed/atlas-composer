import type { AreaGeometry, Ring } from '../src/rewind'
import { describe, expect, it } from 'vitest'
import { cleanRing, hasArea, signedArea, withoutFlatPolygons } from '../src/rewind'

describe('cleanRing and withoutFlatPolygons', () => {
  const cwSquare = (x: number, y: number, size: number): Ring =>
    [[x, y], [x, y + size], [x + size, y + size], [x + size, y], [x, y]]
  const ccwSquare = (x: number, y: number, size: number): Ring => [...cwSquare(x, y, size)].reverse()

  it('strips collapsed flat holes while preserving holes with area', () => {
    const exterior = cwSquare(0, 0, 10)
    const realHole = ccwSquare(2, 2, 2)
    // Collapsed 2-point Vatican-style hole
    const flatHole: Ring = [[5, 5], [5, 5], [5, 5.002], [5, 5]]

    const cleanedPolygon = withoutFlatPolygons({ type: 'Polygon', coordinates: [exterior, realHole, flatHole] })
    expect(cleanedPolygon).toEqual({ type: 'Polygon', coordinates: [exterior, realHole] })

    const cleanedMulti = withoutFlatPolygons({ type: 'MultiPolygon', coordinates: [[exterior, realHole, flatHole]] })
    expect(cleanedMulti).toEqual({ type: 'MultiPolygon', coordinates: [[exterior, realHole]] })
  })

  it('strips exact 1-step spikes (A -> B -> A) and consecutive duplicate points without changing area', () => {
    const spiked: Ring = [[0, 0], [0, 2], [0, 2], [0, 4], [1, 4], [0, 4], [4, 4], [4, 0], [0, 0]]
    const cleaned = cleanRing(spiked)

    expect(cleaned).toEqual([[0, 0], [0, 2], [0, 4], [4, 4], [4, 0], [0, 0]])
    expect(signedArea(cleaned)).toBeCloseTo(signedArea(spiked), 12)
  })

  it('strips collinear 180° fold-backs (including multi-step and cyclic seam wraparound) symmetrically on shared borders', () => {
    // Belgium/Sweden-style collinear reversal: goes north past turnaround vertex then back south on the same meridian
    const forward: Ring = [[0, 0], [0, 4], [0, 3], [4, 3], [4, 0], [0, 0]]
    const reversed: Ring = [...forward].reverse()

    const cleanedForward = cleanRing(forward)
    const cleanedReversed = cleanRing(reversed)

    expect(cleanedForward).toEqual([[0, 0], [0, 3], [4, 3], [4, 0], [0, 0]])
    expect(cleanedReversed).toEqual([...cleanedForward].reverse())
    expect(signedArea(cleanedForward)).toBeCloseTo(signedArea(forward), 12)

    // Multi-step collinear fold-back (Norway-style): +2,+2 then +2,+2 then -3,-3
    const multiStep: Ring = [[0, 0], [2, 2], [4, 4], [1, 1], [4, 0], [0, 0]]
    expect(cleanRing(multiStep)).toEqual([[0, 0], [1, 1], [4, 0], [0, 0]])

    // Fold-back straddling the closing vertex
    const seamSpike: Ring = [[-1, 0], [0, 0], [0, 4], [4, 4], [4, 0], [0, 0], [-1, 0]]
    expect(cleanRing(seamSpike)).toEqual([[0, 0], [0, 4], [4, 4], [4, 0], [0, 0]])
  })

  it('preserves antimeridian-crossing rings such as Antarctica along -89.999', () => {
    const antarctica: Ring = [[-180, -89.999], [90, -89.999], [0, -89.999], [-90, -89.999], [-180, -89.999]]

    expect(cleanRing(antarctica)).toEqual(antarctica)
    expect(hasArea([antarctica])).toBe(true)
  })

  it('keeps a territory made of flat polygons only as a fallback', () => {
    const flat: Ring = [[12.45, 41.90], [12.45, 41.90], [12.45, 41.902], [12.45, 41.90]]
    const singleFlat: AreaGeometry = { type: 'Polygon', coordinates: [flat] }
    const multiFlat: AreaGeometry = { type: 'MultiPolygon', coordinates: [[flat]] }

    expect(withoutFlatPolygons(singleFlat)).toEqual(singleFlat)
    expect(withoutFlatPolygons(multiFlat)).toEqual(multiFlat)
  })
})
