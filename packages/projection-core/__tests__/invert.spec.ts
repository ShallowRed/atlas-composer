import type { SubProjectionEntry } from '../src'

import { geoMercator } from 'd3-geo'
import { describe, expect, it } from 'vitest'
import { invertWithBoundsValidation } from '../src'

const translate: [number, number] = [480, 250]

const WORLD = { minLon: -180, minLat: -80, maxLon: 180, maxLat: 80 }

function entry(id: string, clipExtent?: [[number, number], [number, number]], bounds = WORLD): SubProjectionEntry {
  const projection = geoMercator().scale(100).translate(translate)
  if (clipExtent) {
    projection.clipExtent(clipExtent)
  }
  return { id, projection, bounds }
}

describe('invertWithBoundsValidation', () => {
  it('skips a sub-projection whose clip extent leaves out the pixel', () => {
    const entries = [entry('left', [[0, 0], [480, 500]]), entry('right', [[480, 0], [960, 500]])]

    expect(invertWithBoundsValidation([100, 250], entries)?.territoryId).toBe('left')
  })

  it('inverts a pixel of a frame inside another frame in the sub-projection drawn after', () => {
    const entries = [entry('outer', [[0, 0], [960, 500]]), entry('inner', [[400, 200], [560, 300]])]

    expect(invertWithBoundsValidation([480, 250], entries)?.territoryId).toBe('inner')
    expect(invertWithBoundsValidation([100, 250], entries)?.territoryId).toBe('outer')
  })

  it('inverts a pixel in the sub-projection of the frame whose bounds contain its inverse, when several share the frame', () => {
    const frame: [[number, number], [number, number]] = [[0, 0], [960, 500]]
    const entries = [entry('west', frame, { ...WORLD, maxLon: 0 }), entry('east', frame, { ...WORLD, minLon: 0 })]

    expect(invertWithBoundsValidation([400, 250], entries)?.territoryId).toBe('west')
    expect(invertWithBoundsValidation([560, 250], entries)?.territoryId).toBe('east')
  })

  it('returns null for a pixel of a shared frame whose inverse leaves the bounds of each of its sub-projections', () => {
    const frame: [[number, number], [number, number]] = [[0, 0], [960, 500]]
    const entries = [entry('north', frame, { ...WORLD, minLat: 10 }), entry('south', frame, { ...WORLD, maxLat: -10 })]

    expect(invertWithBoundsValidation([480, 250], entries)).toBeNull()
  })

  it('inverts a pixel in the last sub-projection when it has no clip extent', () => {
    const entries = [entry('framed', [[0, 0], [480, 500]]), entry('unframed')]

    expect(invertWithBoundsValidation([100, 250], entries)?.territoryId).toBe('unframed')
  })
})
