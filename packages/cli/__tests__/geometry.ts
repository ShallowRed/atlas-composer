import type { AreaGeometry, Ring } from '@atlas-composer/preset-library'
import type { ProjectionLike } from '@atlas-composer/projection-loader'
import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import { expect } from 'vitest'

/** The polygons of a geometry, each as its exterior ring followed by its holes */
export function ringsOf(geometry: AreaGeometry): Ring[][] {
  return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
}

/** The number of vertices of the rings of a collection */
export function vertexCount(collection: { features: ReadonlyArray<{ geometry: AreaGeometry }> }): number {
  return collection.features.flatMap(feature => ringsOf(feature.geometry)).flat().flat().length
}

/** Twice the signed area of a ring in a plane with the y axis up: positive for a counterclockwise ring */
export function signedArea(ring: Ring): number {
  let area = 0
  for (let index = 0; index < ring.length - 1; index++) {
    const [x0, y0] = ring[index]!
    const [x1, y1] = ring[index + 1]!
    area += x0! * y1! - x1! * y0!
  }
  return area
}

/** The part of a frame that the canvas shows: left, top, right, bottom */
export function visibleRectangle(projection: ProjectionLike, { width, height }: CompositeProjectionConfig['canvasDimensions']) {
  const [[left, top], [right, bottom]] = projection.clipExtent!() ?? [[0, 0], [width, height]]
  return [Math.max(left, 0), Math.max(top, 0), Math.min(right, width), Math.min(bottom, height)] as const
}

/** The exterior rings turn counterclockwise and the holes clockwise, as RFC 7946 describes them, within the bounds of the longitudes and latitudes */
export function expectRfc7946(geometry: AreaGeometry, highestLatitude: number) {
  for (const polygon of ringsOf(geometry)) {
    polygon.forEach((ring, index) => {
      expect(Math.sign(signedArea(ring))).toBe(index === 0 ? 1 : -1)
      expect(Math.max(...ring.map(([longitude]) => Math.abs(longitude!)))).toBeLessThanOrEqual(180)
      expect(Math.max(...ring.map(([, latitude]) => Math.abs(latitude!)))).toBeLessThanOrEqual(highestLatitude)
    })
  }
}
