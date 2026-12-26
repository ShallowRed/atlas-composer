import type { GeoBounds } from '@atlas-composer/specification'
import type { GeoProjection } from 'd3-geo'
import type { TerritoryCode } from '@/types/branded'
import { geoAzimuthalEqualArea, geoMercator } from 'd3-geo'
import { describe, expect, it } from 'vitest'
import { createProjectionId } from '@/types/branded'
import { boxUnderRect } from '../inset-tracing'

function compositeOf(...frames: { projection: GeoProjection, bounds?: GeoBounds }[]) {
  return {
    getCompositionBorders: () => [],
    getAllSubProjectionData: () => frames.map((frame, index) => ({ territoryCode: `T-${index}` as TerritoryCode, projectionId: createProjectionId('mercator'), scale: 1, ...frame })),
  }
}
function rectAround(projection: GeoProjection, [[west, south], [east, north]]: GeoBounds) {
  const [left, top] = projection([west, north])!
  const [right, bottom] = projection([east, south])!
  return { left, top, right, bottom }
}

const FRANCE: GeoBounds = [[-6.5, 41], [10, 51.1]]
const france = () => geoMercator().center([2, 46.5]).scale(2000).translate([300, 250]).clipExtent([[0, 0], [600, 500]])

describe('boxUnderRect', () => {
  it('reads the places under a rectangle through the projection of its map', () => {
    const projection = france()

    expect(boxUnderRect(rectAround(projection, [[1.45, 48.12], [3.56, 49.24]]), compositeOf({ projection, bounds: FRANCE }))).toEqual([[1.45, 48.12], [3.56, 49.24]])
  })

  it('takes the highest frame under the center', () => {
    const guadeloupe = geoMercator().center([-61.4, 16.2]).scale(9000).translate([100, 400]).clipExtent([[0, 300], [200, 500]])
    const box: GeoBounds = [[-61.6, 16.05], [-61.2, 16.35]]

    expect(boxUnderRect(rectAround(guadeloupe, box), compositeOf({ projection: france(), bounds: FRANCE }, { projection: guadeloupe, bounds: [[-61.9, 15.8], [-61, 16.6]] }))).toEqual(box)
  })

  it('stays inside the bounds of the map', () => {
    const projection = france()

    expect(boxUnderRect(rectAround(projection, [[-9, 47], [-1, 49]]), compositeOf({ projection, bounds: FRANCE }))).toEqual([[-6.5, 47], [-1, 49]])
  })

  it('stops at the antimeridian on the side of the center', () => {
    const projection = geoMercator().rotate([-178, 0]).center([0, -17]).scale(2000).translate([300, 250])

    expect(boxUnderRect({ left: 200, top: 200, right: 390, bottom: 300 }, compositeOf({ projection, bounds: [[176, -21], [-178, -12]] }))![1][0]).toBe(180)
  })

  it('gives nothing outside the maps, for the whole map or for a zone too small', () => {
    const projection = france()
    const composite = compositeOf({ projection, bounds: FRANCE })

    expect(boxUnderRect({ left: 700, top: 0, right: 800, bottom: 100 }, composite)).toBeNull()
    expect(boxUnderRect({ left: -100, top: -100, right: 1000, bottom: 1000 }, compositeOf({ projection: projection.clipExtent(null), bounds: FRANCE }))).toBeNull()
    expect(boxUnderRect(rectAround(projection, [[2, 48], [2.1, 49]]), composite)).toBeNull()
  })

  it('leaves out the points outside the sphere of an azimuthal', () => {
    const projection = geoAzimuthalEqualArea().scale(100).translate([250, 250])
    const box = boxUnderRect({ left: 0, top: 200, right: 420, bottom: 260 }, compositeOf({ projection, bounds: [[-170, -80], [170, 80]] }))

    expect(box!.flat().every(Number.isFinite)).toBe(true)
  })
})
