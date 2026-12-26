import type { GeoBounds } from '@atlas-composer/specification'
import type { CanvasRect } from '@/core/positioning'
import type { CompositeView } from '@/services/projection/composite-projection'
import { boundsFromArray, inExtent, isPointInBounds } from '@atlas-composer/projection-core'
import { clipToBounds } from '@/core/zones'

// Points read along each side of a traced rectangle: a conic or an azimuthal bends its edges
const STEPS = 8

type Point = [number, number]

// The box of the places that a rectangle of the canvas shows on the highest map under its center, cut at the antimeridian.
// Null when no map is under the center, or when the rectangle leaves no part of the map to enlarge
export function boxUnderRect({ left, top, right, bottom }: CanvasRect, composite: CompositeView): GeoBounds | null {
  const center: Point = [(left + right) / 2, (top + bottom) / 2]
  for (const { projection, bounds } of composite.getAllSubProjectionData().reverse()) {
    const extent = projection.clipExtent() ?? null
    const middle = extent && !inExtent(extent, center) ? null : projection.invert?.(center)
    if (!bounds || !middle || !isPointInBounds(middle[0], middle[1], boundsFromArray(bounds))) {
      continue
    }
    const [[minX, minY], [maxX, maxY]] = extent ?? [[left, top], [right, bottom]]
    const [x0, y0, x1, y1] = [Math.max(left, minX), Math.max(top, minY), Math.min(right, maxX), Math.min(bottom, maxY)]
    const steps = Array.from({ length: STEPS + 1 }, (_, index) => index / STEPS)
    const places = steps.flatMap(x => steps.map(y => projection.invert!([x0 + (x1 - x0) * x, y0 + (y1 - y0) * y])))
      .filter((place): place is Point => place !== null && place.every(Number.isFinite))
    // The longitudes on both sides of the center, so that a rectangle across the antimeridian does not go around the globe
    const longitudes = places.map(([lon]) => middle[0] + ((lon - middle[0] + 540) % 360) - 180)
    const latitudes = places.map(([, lat]) => lat)
    return clipToBounds([
      [Math.max(-180, Math.min(...longitudes)), Math.min(...latitudes)],
      [Math.min(180, Math.max(...longitudes)), Math.max(...latitudes)],
    ], bounds)
  }
  return null
}
