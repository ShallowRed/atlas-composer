import type { MultiPolygonGeometry, Position, Ring } from './rewind.js'
import { cleanRing, crossesAntimeridian, isFoldBack, isSamePosition, ringHasArea, signedArea } from './rewind.js'

interface Box {
  west: number
  south: number
  east: number
  north: number
}

interface CrossingDetail {
  indices: [number, number]
  ends: [Position, Position, Position, Position]
  point: Position
}

const EPSILON = 1e-12

function boxOfRing(ring: Ring): Box {
  let west = Infinity
  let south = Infinity
  let east = -Infinity
  let north = -Infinity
  for (const [x, y] of ring) {
    if (x! < west)
      west = x!
    if (x! > east)
      east = x!
    if (y! < south)
      south = y!
    if (y! > north)
      north = y!
  }
  return { west, south, east, north }
}

function boxesOverlap(a: Box, b: Box): boolean {
  return a.east >= b.west && b.east >= a.west && a.north >= b.south && b.north >= a.south
}

function orient2d(a: Position, b: Position, c: Position): number {
  return (b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!)
}

function boxesOverlapSegment(a: Position, b: Position, c: Position, d: Position): boolean {
  return Math.max(a[0]!, b[0]!) >= Math.min(c[0]!, d[0]!)
    && Math.max(c[0]!, d[0]!) >= Math.min(a[0]!, b[0]!)
    && Math.max(a[1]!, b[1]!) >= Math.min(c[1]!, d[1]!)
    && Math.max(c[1]!, d[1]!) >= Math.min(a[1]!, b[1]!)
}

function segmentsIntersect(a: Position, b: Position, c: Position, d: Position): boolean {
  if (!boxesOverlapSegment(a, b, c, d)) {
    return false
  }
  const o1 = Math.sign(orient2d(a, b, c))
  const o2 = Math.sign(orient2d(a, b, d))
  const o3 = Math.sign(orient2d(c, d, a))
  const o4 = Math.sign(orient2d(c, d, b))
  return o1 * o2 <= 0 && o3 * o4 <= 0
}

/**
 * Whether two closed segments cross or overlap in more than a single shared endpoint.
 * Used for inter-polygon validity (OGC allows two polygons to touch at an isolated vertex, never cross or share an edge).
 */
function segmentsImproperlyIntersect(a: Position, b: Position, c: Position, d: Position): boolean {
  if (!segmentsIntersect(a, b, c, d)) {
    return false
  }
  const o1 = orient2d(a, b, c)
  const o2 = orient2d(a, b, d)
  const o3 = orient2d(c, d, a)
  const o4 = orient2d(c, d, b)
  // Collinear: check whether the overlap has non-zero length (more than touching at a single endpoint)
  if (Math.abs(o1) <= EPSILON && Math.abs(o2) <= EPSILON) {
    const axis = Math.abs(b[0]! - a[0]!) >= Math.abs(b[1]! - a[1]!) ? 0 : 1
    const [aMin, aMax] = a[axis]! <= b[axis]! ? [a[axis]!, b[axis]!] : [b[axis]!, a[axis]!]
    const [cMin, cMax] = c[axis]! <= d[axis]! ? [c[axis]!, d[axis]!] : [d[axis]!, c[axis]!]
    return Math.min(aMax, cMax) - Math.max(aMin, cMin) > EPSILON
  }
  // Proper crossing, or T-junction where one endpoint lies in the interior of the other segment
  const sharedVertex = isSamePosition(a, c) || isSamePosition(a, d) || isSamePosition(b, c) || isSamePosition(b, d)
  if (sharedVertex) {
    return false
  }
  return o1 * o2 <= 0 && o3 * o4 <= 0
}

function intersectionPoint(a: Position, b: Position, c: Position, d: Position): Position {
  const dx1 = b[0]! - a[0]!
  const dy1 = b[1]! - a[1]!
  const dx2 = d[0]! - c[0]!
  const dy2 = d[1]! - c[1]!
  const denom = dx1 * dy2 - dy1 * dx2
  if (Math.abs(denom) <= EPSILON) {
    return [(a[0]! + b[0]! + c[0]! + d[0]!) / 4, (a[1]! + b[1]! + c[1]! + d[1]!) / 4]
  }
  const t = ((c[0]! - a[0]!) * dy2 - (c[1]! - a[1]!) * dx2) / denom
  return [a[0]! + t * dx1, a[1]! + t * dy1]
}

function pointOnSegment(point: Position, a: Position, b: Position): boolean {
  if (point[0]! < Math.min(a[0]!, b[0]!) - EPSILON || point[0]! > Math.max(a[0]!, b[0]!) + EPSILON) {
    return false
  }
  if (point[1]! < Math.min(a[1]!, b[1]!) - EPSILON || point[1]! > Math.max(a[1]!, b[1]!) + EPSILON) {
    return false
  }
  const cross = Math.abs(orient2d(a, b, point))
  const length = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!)
  return length === 0 ? isSamePosition(point, a) : cross <= EPSILON * length
}

function pointOnRing(point: Position, ring: Ring): boolean {
  for (let i = 0; i < ring.length - 1; i++) {
    if (pointOnSegment(point, ring[i]!, ring[i + 1]!)) {
      return true
    }
  }
  return false
}

function pointStrictlyInRing(point: Position, ring: Ring): boolean {
  if (pointOnRing(point, ring)) {
    return false
  }
  const [px, py] = point
  let inside = false
  for (let i = 0; i < ring.length - 1; i++) {
    const [x0, y0] = ring[i]!
    const [x1, y1] = ring[i + 1]!
    if ((y0! > py!) !== (y1! > py!) && px! < x0! + ((py! - y0!) * (x1! - x0!)) / (y1! - y0!)) {
      inside = !inside
    }
  }
  return inside
}

/** Planar point-in-polygon test: strictly inside the exterior ring and outside all holes */
export function pointStrictlyInPolygon(point: Position, polygon: Ring[]): boolean {
  const [exterior, ...holes] = polygon
  if (!exterior || !pointStrictlyInRing(point, exterior)) {
    return false
  }
  return holes.every(hole => !pointStrictlyInRing(point, hole) && !pointOnRing(point, hole))
}

function pointInOrOnPolygon(point: Position, polygon: Ring[]): boolean {
  const [exterior, ...holes] = polygon
  if (!exterior) {
    return false
  }
  if (pointOnRing(point, exterior)) {
    return true
  }
  if (!pointStrictlyInRing(point, exterior)) {
    return false
  }
  return holes.every(hole => !pointStrictlyInRing(point, hole))
}

function ringCentroid(ring: Ring): Position {
  const area = signedArea(ring)
  if (Math.abs(area) <= EPSILON) {
    const open = ring.slice(0, -1)
    return [
      open.reduce((sum, [x]) => sum + x!, 0) / open.length,
      open.reduce((sum, [, y]) => sum + y!, 0) / open.length,
    ]
  }
  const [ox, oy] = ring[0]!
  let cx = 0
  let cy = 0
  for (let i = 0; i < ring.length - 1; i++) {
    const [x0, y0] = [ring[i]![0]! - ox!, ring[i]![1]! - oy!]
    const [x1, y1] = [ring[i + 1]![0]! - ox!, ring[i + 1]![1]! - oy!]
    const factor = x0 * y1 - x1 * y0
    cx += (x0 + x1) * factor
    cy += (y0 + y1) * factor
  }
  return [ox! + cx / (3 * area), oy! + cy / (3 * area)]
}

function firstCrossingDetail(ring: Ring): CrossingDetail | undefined {
  const last = ring.length - 1
  for (let first = 0; first < last; first++) {
    const a = ring[first]!
    const b = ring[first + 1]!
    for (let second = first + 2; second < last; second++) {
      if (first === 0 && second === last - 1) {
        continue
      }
      const c = ring[second]!
      const d = ring[second + 1]!
      if (segmentsIntersect(a, b, c, d)) {
        return { indices: [first, second], ends: [a, b, c, d], point: intersectionPoint(a, b, c, d) }
      }
    }
  }
  return undefined
}

/** The ends of the first two non-adjacent segments of a ring that cross or touch */
export function ringCrossingOf(ring: Ring): Position[] | undefined {
  return firstCrossingDetail(ring)?.ends
}

function ringsCrossingOf(first: Ring, second: Ring): Position[] | undefined {
  if (!boxesOverlap(boxOfRing(first), boxOfRing(second))) {
    return undefined
  }
  for (let i = 0; i < first.length - 1; i++) {
    const a = first[i]!
    const b = first[i + 1]!
    for (let j = 0; j < second.length - 1; j++) {
      const c = second[j]!
      const d = second[j + 1]!
      if (segmentsImproperlyIntersect(a, b, c, d)) {
        return [a, b, c, d]
      }
    }
  }
  return undefined
}

/** The ends of the first two segments from two polygons that cross or improperly overlap */
export function polygonsCrossingOf(first: Ring[], second: Ring[]): Position[] | undefined {
  if (!boxesOverlap(boxOfRing(first[0]!), boxOfRing(second[0]!))) {
    return undefined
  }
  for (const ringA of first) {
    for (const ringB of second) {
      const crossing = ringsCrossingOf(ringA, ringB)
      if (crossing) {
        return crossing
      }
    }
  }
  return undefined
}

function isOnAntimeridian([longitude]: Position): boolean {
  return Math.abs(longitude!) === 180
}

function hasAntimeridianRun(ring: Ring): boolean {
  const open = ring.length >= 2 && isSamePosition(ring[0]!, ring.at(-1)!) ? ring.slice(0, -1) : ring
  if (open.length < 3) {
    return false
  }
  const flags = open.map(isOnAntimeridian)
  return flags.some((on, index) => on && flags.at(index - 1) && flags.at(index - 2))
}

/** Keeps only the two ends of each run of vertices along ±180°, starting off the antimeridian */
export function tidyAntimeridianRing(ring: Ring): Ring {
  if (ring.length < 4) {
    return ring
  }
  const open = isSamePosition(ring[0]!, ring.at(-1)!) ? ring.slice(0, -1) : ring.slice()
  const start = open.findIndex(vertex => !isOnAntimeridian(vertex))
  if (start === -1) {
    return []
  }
  const rotated = [...open.slice(start), ...open.slice(0, start)]
  const kept: Position[] = []
  for (const vertex of rotated) {
    const last = kept.at(-1)
    if (last && isSamePosition(last, vertex)) {
      continue
    }
    if (isOnAntimeridian(vertex) && last && isOnAntimeridian(last) && isOnAntimeridian(kept.at(-2) ?? [0, 0])) {
      kept.pop()
    }
    kept.push(vertex)
  }
  return kept.length < 3 ? [] : [...kept, kept[0]!]
}

/**
 * Untangles a self-crossing Natural Earth fallback sliver by iteratively dropping the crossing endpoint
 * closest to the self-intersection point while preserving ring orientation and non-zero area.
 */
export function untangleRing(ring: Ring, maxSteps = 8): Ring {
  let current = cleanRing(ring)
  if (current.length < 4) {
    return current
  }
  const wantedSign = Math.sign(signedArea(current))
  for (let step = 0; step < maxSteps; step++) {
    const detail = firstCrossingDetail(current)
    if (!detail) {
      return current
    }
    const open = current.slice(0, -1)
    const [first, second] = detail.indices
    const candidateIndices = [...new Set([first, (first + 1) % open.length, second, (second + 1) % open.length])]
    const ordered = candidateIndices
      .map(index => ({
        index,
        distance: Math.hypot(open[index]![0]! - detail.point[0]!, open[index]![1]! - detail.point[1]!),
      }))
      .sort((a, b) => a.distance - b.distance)

    let nextRing: Ring | undefined
    for (const { index } of ordered) {
      const reduced = open.filter((_, i) => i !== index)
      if (reduced.length < 3) {
        continue
      }
      const cleaned = cleanRing([...reduced, reduced[0]!])
      if (!ringHasArea(cleaned)) {
        continue
      }
      if (wantedSign !== 0 && Math.sign(signedArea(cleaned)) !== wantedSign) {
        continue
      }
      if (!firstCrossingDetail(cleaned)) {
        return cleaned
      }
      if (!nextRing) {
        nextRing = cleaned
      }
    }
    if (!nextRing) {
      return current
    }
    current = nextRing
  }
  return current
}

/** Whether `candidate` duplicates a hole of `host` (USGS exports enclosed lakes/lagoons both as holes and as island polygons) */
export function duplicatesHoleOf(candidate: Ring[], host: Ring[]): boolean {
  if (host.length < 2) {
    return false
  }
  const candidateExterior = candidate[0]!
  const candidateBox = boxOfRing(candidateExterior)
  const candidateArea = Math.abs(signedArea(candidateExterior)) / 2
  const candidateCenter = ringCentroid(candidateExterior)

  for (const hole of host.slice(1)) {
    const holeBox = boxOfRing(hole)
    if (!boxesOverlap(candidateBox, holeBox)) {
      continue
    }
    const holeArea = Math.abs(signedArea(hole)) / 2
    if (holeArea === 0) {
      continue
    }
    const holeCenter = ringCentroid(hole)
    const centerMatches = pointStrictlyInRing(candidateCenter, hole) || pointStrictlyInRing(holeCenter, candidateExterior)
    if (!centerMatches) {
      continue
    }
    if (candidateArea >= 0.5 * holeArea || ringsCrossingOf(candidateExterior, hole) !== undefined) {
      return true
    }
  }
  return false
}

/**
 * Resolves a residual overlap between two island polygons by trimming vertices of the smaller polygon
 * that lie inside or on the larger polygon (or whose edges still cross it). Returns null when nothing valid remains.
 */
export function trimOverlappingPolygon(smaller: Ring[], larger: Ring[]): Ring[] | null {
  const [exterior, ...holes] = smaller
  if (!exterior || exterior.length < 4) {
    return null
  }
  const wantedSign = Math.sign(signedArea(exterior))
  let open = exterior.slice(0, -1).filter(vertex => !pointInOrOnPolygon(vertex, larger))
  if (open.length < 3) {
    return null
  }
  let ring = cleanRing([...open, open[0]!])
  if (!ringHasArea(ring)) {
    return null
  }

  for (let attempt = 0; attempt < 16; attempt++) {
    const crossing = polygonsCrossingOf([ring], larger)
    if (!crossing) {
      break
    }
    const [a, b] = crossing
    open = ring.slice(0, -1)
    const idxA = open.findIndex(vertex => isSamePosition(vertex, a!))
    const idxB = open.findIndex(vertex => isSamePosition(vertex, b!))
    const dropIndex = idxA >= 0 ? idxA : idxB
    if (dropIndex < 0 || open.length <= 3) {
      return null
    }
    open = open.filter((_, i) => i !== dropIndex)
    ring = cleanRing([...open, open[0]!])
    if (!ringHasArea(ring)) {
      return null
    }
  }

  if (wantedSign !== 0 && Math.sign(signedArea(ring)) !== wantedSign) {
    return null
  }
  if (firstCrossingDetail(ring) || polygonsCrossingOf([ring], larger)) {
    return null
  }
  const keptHoles = holes.filter(hole => ringHasArea(hole) && !ringsCrossingOf(ring, hole) && hole.slice(0, -1).every(pt => pointStrictlyInRing(pt, ring)))
  return [ring, ...keptHoles]
}

function antimeridianEdge(ring: Ring): { side: 180 | -180, firstIndex: number, secondIndex: number, south: number, north: number } | undefined {
  const open = ring.slice(0, -1)
  for (let i = 0; i < open.length; i++) {
    const j = (i + 1) % open.length
    const a = open[i]!
    const b = open[j]!
    if ((a[0] === 180 && b[0] === 180) || (a[0] === -180 && b[0] === -180)) {
      return {
        side: a[0] as 180 | -180,
        firstIndex: i,
        secondIndex: j,
        south: Math.min(a[1]!, b[1]!),
        north: Math.max(a[1]!, b[1]!),
      }
    }
  }
  return undefined
}

/**
 * Aligns the ±180° cut latitudes of two halves of an island split by the antimeridian when one half comes from USGS
 * and the other from Natural Earth (or a fold-back shifted one cut end). Matching endpoints allow d3-geo-projection's
 * geoStitch to rejoin the island cleanly without leaving two polygons sharing a 1D edge along the antimeridian.
 */
export function alignAntimeridianHalves(polygons: Ring[][]): Ring[][] {
  const aligned = polygons.map(polygon => polygon.map(ring => ring.map(point => [...point])))
  for (let i = 0; i < aligned.length; i++) {
    const edgeI = antimeridianEdge(aligned[i]![0]!)
    if (!edgeI) {
      continue
    }
    for (let j = i + 1; j < aligned.length; j++) {
      const edgeJ = antimeridianEdge(aligned[j]![0]!)
      if (!edgeJ || edgeI.side === edgeJ.side) {
        continue
      }
      if (Math.min(edgeI.north, edgeJ.north) <= Math.max(edgeI.south, edgeJ.south)) {
        continue
      }
      if (edgeI.south === edgeJ.south && edgeI.north === edgeJ.north) {
        continue
      }
      // Snap the smaller half's two ±180° cut vertices to the larger half's cut latitudes
      const areaI = Math.abs(signedArea(aligned[i]![0]!))
      const areaJ = Math.abs(signedArea(aligned[j]![0]!))
      const [targetIdx, targetEdge, sourceEdge] = areaI <= areaJ ? [i, edgeI, edgeJ] : [j, edgeJ, edgeI]
      const open = aligned[targetIdx]![0]!.slice(0, -1)
      const firstIsSouth = open[targetEdge.firstIndex]![1]! <= open[targetEdge.secondIndex]![1]!
      const candidateOpen = open.map((point, index) => {
        if (index === targetEdge.firstIndex) {
          return [targetEdge.side, firstIsSouth ? sourceEdge.south : sourceEdge.north]
        }
        if (index === targetEdge.secondIndex) {
          return [targetEdge.side, firstIsSouth ? sourceEdge.north : sourceEdge.south]
        }
        return point
      })
      const candidateRing = cleanRing([...candidateOpen, candidateOpen[0]!])
      if (ringHasArea(candidateRing) && !firstCrossingDetail(candidateRing) && Math.sign(signedArea(candidateRing)) === Math.sign(signedArea(aligned[targetIdx]![0]!))) {
        aligned[targetIdx]![0] = candidateRing
      }
    }
  }
  return aligned
}

function polygonsOverlapOrNest(first: Ring[], second: Ring[]): string | undefined {
  if (!boxesOverlap(boxOfRing(first[0]!), boxOfRing(second[0]!))) {
    return undefined
  }
  if (duplicatesHoleOf(first, second) || duplicatesHoleOf(second, first)) {
    return 'duplicates a hole of another polygon'
  }
  if (polygonsCrossingOf(first, second)) {
    return 'crosses or shares an edge with another polygon'
  }
  if (first[0]!.slice(0, -1).some(point => pointStrictlyInPolygon(point, second))
    || second[0]!.slice(0, -1).some(point => pointStrictlyInPolygon(point, first))) {
    return 'is nested inside another polygon'
  }
  return undefined
}

/**
 * Validates all OGC/GEOS-relevant planar geometry invariants of a coast MultiPolygon in d3-geo winding:
 * closed rings, no consecutive duplicates, no flat exteriors or flat holes, no ±180° fold-back runs,
 * no collinear 180° spikes, correct d3-geo winding, no self-intersections, valid holes inside their exterior,
 * no duplicate hole-polygons, and no inter-polygon crossings or nested shells.
 */
export function listCoastGeometryErrors(code: string, geometry: MultiPolygonGeometry): string[] {
  const errors: string[] = []
  const polygons = geometry.coordinates

  for (let pi = 0; pi < polygons.length; pi++) {
    const polygon = polygons[pi]!
    for (let ri = 0; ri < polygon.length; ri++) {
      const ring = polygon[ri]!
      const label = `${code} polygon ${pi} ${ri === 0 ? 'exterior' : `hole ${ri}`}`
      if (ring.length < 4) {
        errors.push(`${label} has fewer than 4 positions`)
        continue
      }
      if (!isSamePosition(ring[0]!, ring.at(-1)!)) {
        errors.push(`${label} is not closed`)
        continue
      }
      if (crossesAntimeridian(ring)) {
        errors.push(`${label} crosses the antimeridian without being cut`)
      }
      if (hasAntimeridianRun(ring)) {
        errors.push(`${label} has 3+ consecutive vertices along ±180°`)
      }
      const open = ring.slice(0, -1)
      let hasDup = false
      let hasSpike = false
      for (let i = 0; i < open.length; i++) {
        const prev = open[(i - 1 + open.length) % open.length]!
        const curr = open[i]!
        const next = open[(i + 1) % open.length]!
        if (isSamePosition(curr, next)) {
          hasDup = true
        }
        else if (isFoldBack(prev, curr, next)) {
          hasSpike = true
        }
      }
      if (hasDup) {
        errors.push(`${label} has consecutive duplicate vertices`)
      }
      if (hasSpike) {
        errors.push(`${label} has a 180° fold-back or spike`)
      }
      if (!ringHasArea(ring)) {
        errors.push(`${label} has no area (flat ring)`)
      }
      else {
        const area = signedArea(ring)
        const expectedClockwise = ri === 0
        if ((expectedClockwise && area >= 0) || (!expectedClockwise && area <= 0)) {
          errors.push(`${label} has wrong d3-geo winding order`)
        }
      }
      if (ringCrossingOf(ring)) {
        errors.push(`${label} self-intersects`)
      }
    }

    const [exterior, ...holes] = polygon
    if (exterior && exterior.length >= 4) {
      for (let hi = 0; hi < holes.length; hi++) {
        const hole = holes[hi]!
        if (hole.length < 4) {
          continue
        }
        if (ringsCrossingOf(exterior, hole)) {
          errors.push(`${code} polygon ${pi} hole ${hi + 1} crosses or shares an edge with its exterior`)
        }
        else if (!pointStrictlyInRing(ringCentroid(hole), exterior)) {
          errors.push(`${code} polygon ${pi} hole ${hi + 1} lies outside its exterior`)
        }
        for (let hj = hi + 1; hj < holes.length; hj++) {
          const otherHole = holes[hj]!
          if (otherHole.length < 4) {
            continue
          }
          if (ringsCrossingOf(hole, otherHole)) {
            errors.push(`${code} polygon ${pi} holes ${hi + 1} and ${hj + 1} intersect`)
          }
          else if (pointStrictlyInRing(ringCentroid(hole), otherHole) || pointStrictlyInRing(ringCentroid(otherHole), hole)) {
            errors.push(`${code} polygon ${pi} holes ${hi + 1} and ${hj + 1} are nested`)
          }
        }
      }
    }
  }

  for (let i = 0; i < polygons.length; i++) {
    for (let j = i + 1; j < polygons.length; j++) {
      const issue = polygonsOverlapOrNest(polygons[i]!, polygons[j]!)
      if (issue) {
        errors.push(`${code} polygon ${i} and polygon ${j}: ${issue}`)
      }
      const edgeI = polygons[i]![0] ? antimeridianEdge(polygons[i]![0]!) : undefined
      const edgeJ = polygons[j]![0] ? antimeridianEdge(polygons[j]![0]!) : undefined
      if (edgeI && edgeJ && edgeI.side !== edgeJ.side
        && Math.min(edgeI.north, edgeJ.north) > Math.max(edgeI.south, edgeJ.south)
        && (edgeI.south !== edgeJ.south || edgeI.north !== edgeJ.north)) {
        errors.push(`${code} polygon ${i} and polygon ${j}: overlapping ±180° cuts do not match for stitching`)
      }
    }
  }

  return errors
}
