export type Position = number[]
export type Ring = Position[]

export interface PolygonGeometry {
  type: 'Polygon'
  coordinates: Ring[]
}

export interface MultiPolygonGeometry {
  type: 'MultiPolygon'
  coordinates: Ring[][]
}

export type AreaGeometry = PolygonGeometry | MultiPolygonGeometry

// In square degrees: below it, a ring of Natural Earth is a line of aligned points
const FLAT_AREA = 1e-12

// Sine of the largest angle from 180° still read as a collinear fold-back (covers IEEE 754 noise on the 100k Natural Earth grid)
const COLLINEAR_TOLERANCE = 1e-9

export function isSamePosition(a: Position, b: Position): boolean {
  return a[0] === b[0] && a[1] === b[1]
}

// Twice the signed area of a ring in a plane with the y axis up: positive for a counterclockwise ring.
// Measured from the first point of the ring: products of large coordinates would lose the area of a small ring
export function signedArea(ring: Ring): number {
  let area = 0
  const [originX, originY] = ring[0] ?? []
  for (let index = 0; index < ring.length - 1; index++) {
    const [x0, y0] = ring[index]!
    const [x1, y1] = ring[index + 1]!
    area += (x0! - originX!) * (y1! - originY!) - (x1! - originX!) * (y0! - originY!)
  }
  return area
}

export function polygonsOf(geometry: AreaGeometry | null): Ring[][] {
  if (!geometry) {
    return []
  }
  return geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates]
}

function longitudeSpan(ring: Ring): number {
  let min = Infinity
  let max = -Infinity
  for (const [longitude] of ring) {
    min = Math.min(min, longitude!)
    max = Math.max(max, longitude!)
  }
  return max - min
}

// A ring that spans more than 180° of longitude crosses the antimeridian: its area and its orientation in a plane say nothing of those on the sphere
export function crossesAntimeridian(ring: Ring): boolean {
  return longitudeSpan(ring) > 180
}

/** Whether `b` doubles back by 180° along `a -> b -> c` without enclosing any area (exact spike `a == c` or collinear reversal) */
export function isFoldBack(a: Position, b: Position, c: Position): boolean {
  if (isSamePosition(a, c)) {
    return true
  }
  const ux = b[0]! - a[0]!
  const uy = b[1]! - a[1]!
  const vx = c[0]! - b[0]!
  const vy = c[1]! - b[1]!
  // Segments jumping across the antimeridian (such as Antarctica along -89.999) are monotonic on the sphere
  if (Math.abs(ux) > 180 || Math.abs(vx) > 180) {
    return false
  }
  const dot = ux * vx + uy * vy
  if (dot >= 0) {
    return false
  }
  const cross = ux * vy - uy * vx
  const lengthProduct = Math.hypot(ux, uy) * Math.hypot(vx, vy)
  return lengthProduct > 0 && Math.abs(cross) <= COLLINEAR_TOLERANCE * lengthProduct
}

/**
 * Strips consecutive duplicate points and zero-area 180° spikes/fold-backs from a closed ring without shifting any kept vertex.
 * Returns an empty ring when fewer than three distinct vertices remain.
 */
export function cleanRing(ring: Ring): Ring {
  if (ring.length < 4) {
    return []
  }
  const open = isSamePosition(ring[0]!, ring.at(-1)!) ? ring.slice(0, -1) : ring.slice()
  const kept: Position[] = []

  for (const point of open) {
    kept.push(point)
    while (kept.length >= 2 && isSamePosition(kept.at(-2)!, kept.at(-1)!)) {
      kept.pop()
    }
    while (kept.length >= 3 && isFoldBack(kept.at(-3)!, kept.at(-2)!, kept.at(-1)!)) {
      const last = kept.pop()!
      kept.pop()
      kept.push(last)
      while (kept.length >= 2 && isSamePosition(kept.at(-2)!, kept.at(-1)!)) {
        kept.pop()
      }
    }
  }

  let changed = true
  while (changed && kept.length >= 2) {
    changed = false
    if (isSamePosition(kept[0]!, kept.at(-1)!)) {
      kept.pop()
      changed = true
    }
    else if (kept.length >= 3 && isFoldBack(kept.at(-2)!, kept.at(-1)!, kept[0]!)) {
      kept.pop()
      changed = true
    }
    else if (kept.length >= 3 && isFoldBack(kept.at(-1)!, kept[0]!, kept[1]!)) {
      kept.shift()
      changed = true
    }
  }

  return kept.length < 3 ? [] : [...kept, kept[0]!]
}

/** Whether a single ring encloses an area (or spans more than 180° of longitude, such as Antarctica at 50m) */
export function ringHasArea(ring: Ring | undefined): boolean {
  return ring !== undefined && ring.length >= 4 && (crossesAntimeridian(ring) || Math.abs(signedArea(ring)) / 2 >= FLAT_AREA)
}

function orient(geometry: AreaGeometry, exteriorCounterclockwise: boolean, keep: (ring: Ring) => boolean): AreaGeometry {
  const orientPolygon = (polygon: Ring[]) => polygon.map((ring, index) => {
    if (keep(ring)) {
      return ring
    }
    const counterclockwise = signedArea(ring) > 0
    const wanted = index === 0 ? exteriorCounterclockwise : !exteriorCounterclockwise
    return counterclockwise === wanted ? ring : [...ring].reverse()
  })
  return geometry.type === 'Polygon'
    ? { type: 'Polygon', coordinates: orientPolygon(geometry.coordinates) }
    : { type: 'MultiPolygon', coordinates: geometry.coordinates.map(orientPolygon) }
}

/**
 * Orients the rings of a geometry in longitude and latitude as d3-geo reads them: exterior rings clockwise.
 * A ring that spans more than 180° of longitude keeps its orientation.
 */
export function rewindToD3(geometry: AreaGeometry): AreaGeometry {
  return orient(geometry, false, crossesAntimeridian)
}

/**
 * Whether the exterior ring of a polygon has an area, which a ring of aligned points of Natural Earth lacks. A ring that
 * spans more than 180° of longitude has one, such as the ring of Antarctica at 50m, which follows the latitude -89.999.
 */
export function hasArea(polygon: Ring[]): boolean {
  return ringHasArea(polygon[0])
}

function cleanPolygon(polygon: Ring[]): Ring[] | null {
  const [exterior, ...holes] = polygon
  const cleanedExterior = exterior ? cleanRing(exterior) : []
  if (!ringHasArea(cleanedExterior)) {
    return null
  }
  const keptHoles = holes.map(cleanRing).filter(ringHasArea)
  return [cleanedExterior, ...keptHoles]
}

/**
 * Strips zero-area 180° spikes/fold-backs, collapsed flat holes (such as the Vatican hole in Italy at 10m), and
 * polygons whose exterior ring has no area: neither a plane nor d3-geo can give a flat ring an orientation, and
 * d3-geo reads it as the whole sphere.
 */
export function withoutFlatPolygons(geometry: AreaGeometry): AreaGeometry {
  if (geometry.type === 'Polygon') {
    const cleaned = cleanPolygon(geometry.coordinates)
    return cleaned ? { type: 'Polygon', coordinates: cleaned } : geometry
  }
  const polygons = geometry.coordinates.map(cleanPolygon).filter((polygon): polygon is Ring[] => polygon !== null)
  // A territory made of flat polygons only, such as the Vatican at 10m, keeps them
  return polygons.length > 0 ? { type: 'MultiPolygon', coordinates: polygons } : geometry
}

/** Orients the rings of a planar geometry as RFC 7946, section 3.1.6, asks: exterior rings counterclockwise. */
export function rewindToRfc7946(geometry: AreaGeometry): AreaGeometry {
  return orient(geometry, true, () => false)
}
