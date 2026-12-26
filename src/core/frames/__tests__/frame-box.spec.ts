import type { GeoBounds } from '@atlas-composer/specification'
import type { GeoProjection } from 'd3-geo'
import { geoAzimuthalEqualArea, geoConicConformal, geoMercator } from 'd3-geo'
import { describe, expect, it } from 'vitest'
import { boxedGeometry, boxesMeet, frameBox, geometryInFrame } from '@/core/frames'

// The inverse of each point of the edge of the frame of a projection, a hundred points per side
function edgeInverses(projection: GeoProjection): [number, number][] {
  const [[x0, y0], [x1, y1]] = projection.clipExtent()!
  return Array.from({ length: 101 }, (_, i) => i / 100).flatMap(t => [
    [x0 + (x1 - x0) * t, y0],
    [x0 + (x1 - x0) * t, y1],
    [x0, y0 + (y1 - y0) * t],
    [x1, y0 + (y1 - y0) * t],
  ] as [number, number][]).map(point => projection.invert!(point)!)
}

describe('frameBox', () => {
  it.each([
    ['Mercator', geoMercator().center([55.5, -21]).scale(8000).translate([300, 300]).clipExtent([[200, 200], [400, 380]])],
    ['conic', geoConicConformal().parallels([44, 49]).rotate([-3, 0]).center([0, 46.5]).scale(2500).translate([480, 250]).clipExtent([[100, 50], [860, 450]])],
  ])('contains the inverse of each point of the edge of a %s frame', (_, projection) => {
    const [[west, south], [east, north]] = frameBox(projection)!

    for (const [lon, lat] of edgeInverses(projection)) {
      expect(lon).toBeGreaterThanOrEqual(west)
      expect(lon).toBeLessThanOrEqual(east)
      expect(lat).toBeGreaterThanOrEqual(south)
      expect(lat).toBeLessThanOrEqual(north)
    }
  })

  it('gives no box for a frame that crosses the meridian 180', () => {
    expect(frameBox(geoMercator().rotate([-180, 0]).center([0, -17]).scale(3000).translate([200, 200]).clipExtent([[100, 100], [300, 300]]))).toBeNull()
  })

  it('gives no box for a frame that contains a pole', () => {
    expect(frameBox(geoAzimuthalEqualArea().rotate([0, -90]).scale(300).translate([200, 200]).clipExtent([[100, 100], [300, 300]]))).toBeNull()
  })

  it('gives no box without clipExtent', () => {
    expect(frameBox(geoMercator())).toBeNull()
  })
})

describe('boxesMeet', () => {
  const frame: GeoBounds = [[0, 40], [10, 50]]

  it('meets a box that overlaps the frame, and misses a box beside it or above it', () => {
    expect(boxesMeet([[8, 48], [12, 52]], frame)).toBe(true)
    expect(boxesMeet([[11, 40], [20, 50]], frame)).toBe(false)
    expect(boxesMeet([[0, 51], [10, 60]], frame)).toBe(false)
  })

  it('meets a box that crosses the meridian 180 on either side of it', () => {
    // geoBounds gives a west greater than the east for a box that crosses the meridian 180
    const crossing: GeoBounds = [[170, -20], [-170, -10]]

    expect(boxesMeet(crossing, [[175, -18], [179, -12]])).toBe(true)
    expect(boxesMeet(crossing, [[-179, -18], [-175, -12]])).toBe(true)
    expect(boxesMeet(crossing, [[0, -18], [10, -12]])).toBe(false)
    expect(boxesMeet([[175, -18], [179, -12]], crossing)).toBe(true)
    expect(boxesMeet([[-179, -18], [-175, -12]], crossing)).toBe(true)
    expect(boxesMeet([[0, -18], [10, -12]], crossing)).toBe(false)
    expect(boxesMeet(crossing, crossing)).toBe(true)
  })
})

describe('geometryInFrame', () => {
  // A polygon across the meridian 180 and a polygon far from it, each ring clockwise as d3 reads an exterior ring
  const crossing: GeoJSON.Position[][] = [[[178, -18], [178, -14], [-178, -14], [-178, -18], [178, -18]]]
  const far: GeoJSON.Position[][] = [[[0, 0], [0, 2], [2, 2], [2, 0], [0, 0]]]
  const boxed = boxedGeometry({ type: 'MultiPolygon', coordinates: [crossing, far] })

  it('keeps the polygons whose box meets the frame, on either side of the meridian 180', () => {
    expect(geometryInFrame(boxed, [[-179.5, -17], [-179, -16]])).toEqual({ type: 'MultiPolygon', coordinates: [crossing] })
    expect(geometryInFrame(boxed, [[179, -17], [179.5, -16]])).toEqual({ type: 'MultiPolygon', coordinates: [crossing] })
  })

  it('gives the whole geometry without a box of the frame or when each polygon meets it, and null when none does', () => {
    expect(geometryInFrame(boxed, null)).toBe(boxed.geometry)
    expect(geometryInFrame(boxed, [[-180, -20], [180, 5]])).toBe(boxed.geometry)
    expect(geometryInFrame(boxed, [[60, 40], [70, 50]])).toBeNull()
  })
})
