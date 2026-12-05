type Point = [number, number]

// A rectangle of longitudes and latitudes, [[west, south], [east, north]]; as with geoBounds of d3-geo, the west exceeds the east when the box crosses the meridian 180
export type LonLatBox = [[number, number], [number, number]]

interface FramedProjection {
  clipExtent?: () => [[number, number], [number, number]] | null
  invert?: (point: Point) => Point | null
}

const POINTS_PER_SIDE = 17
// The edge of a frame curves between two of its points on the globe
const MARGIN = 1
const MAX_LATITUDE = 85

// The box of the inverses of the points along the edge of the frame of a projection, widened by a degree; null when an inverse is missing, when the frame crosses the meridian 180 or comes near a pole, as the edge then leaves out a part of the frame
export function frameBox(projection: FramedProjection): LonLatBox | null {
  const extent = projection.clipExtent?.()
  if (!extent || !projection.invert) {
    return null
  }
  const [[x0, y0], [x1, y1]] = extent
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity]
  for (let i = 0; i < POINTS_PER_SIDE; i++) {
    const t = i / (POINTS_PER_SIDE - 1)
    const x = x0 + (x1 - x0) * t
    const y = y0 + (y1 - y0) * t
    for (const point of [[x, y0], [x, y1], [x0, y], [x1, y]] as Point[]) {
      const inverse = projection.invert(point)
      if (!inverse || !Number.isFinite(inverse[0]) || !Number.isFinite(inverse[1])) {
        return null
      }
      west = Math.min(west, inverse[0])
      east = Math.max(east, inverse[0])
      south = Math.min(south, inverse[1])
      north = Math.max(north, inverse[1])
    }
  }
  const box: LonLatBox = [[west - MARGIN, south - MARGIN], [east + MARGIN, north + MARGIN]]
  return box[1][0] - box[0][0] > 180 || box[0][1] < -MAX_LATITUDE || box[1][1] > MAX_LATITUDE ? null : box
}

// A box meets the box of a frame; a box that crosses the meridian 180 counts as its two parts on each side of it
export function boxesMeet([[west, south], [east, north]]: LonLatBox, [[frameWest, frameSouth], [frameEast, frameNorth]]: LonLatBox): boolean {
  if (north < frameSouth || south > frameNorth) {
    return false
  }
  const spans: Point[] = west > east ? [[west, 180], [-180, east]] : [[west, east]]
  return spans.some(([spanWest, spanEast]) => spanEast >= frameWest && spanWest <= frameEast)
}
