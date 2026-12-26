import type { Polygon } from 'topojson-specification'
import type { AreaGeometry, Position, Ring } from './rewind.js'
import { merge } from 'topojson-client'
import { topology } from 'topojson-server'
import { holds, kilometers, nearestOnEdge } from './polygons.js'
import { polygonsOf, rewindToD3 } from './rewind.js'

/** A line that separates an area from the country that holds it */
export interface Cut {
  id: string
  /** Owner of the polygon that the line cuts */
  country: string
  /** A place of the area that the line separates */
  inside: Position
  line: readonly Position[]
}

export class CutError extends Error {}

// An end of a line takes the nearest vertex of the country up to this distance, and becomes a vertex of its nearest edge beyond
const VERTEX_DISTANCE_KM = 1
const FARTHEST_END_KM = 3

/** A polygon with its owner, the country or the territory that holds it */
export interface Part {
  owner: string
  polygon: Ring[]
}

const isSame = (a: Position, b: Position) => a[0] === b[0] && a[1] === b[1]

// The vertex of the ring where a line ends. A new vertex enters every ring that shares its edge, so that neighbors keep a common border
function endVertex(end: Position, ring: Ring, parts: readonly Part[], line: string): Position {
  const nearest = ring.reduce((best, vertex) => kilometers(end, vertex) < kilometers(end, best) ? vertex : best)
  if (kilometers(end, nearest) <= VERTEX_DISTANCE_KM) {
    return nearest
  }
  const edges = ring.slice(1).map((to, index) => ({ from: ring[index]!, to, point: nearestOnEdge(end, ring[index]!, to) }))
  const { from, to, point } = edges.reduce((best, edge) => kilometers(end, edge.point) < kilometers(end, best.point) ? edge : best)
  if (kilometers(end, point) > FARTHEST_END_KM) {
    throw new CutError(`The line ${line} ends ${kilometers(end, point).toFixed(1)} km away from the border of the country that it cuts`)
  }
  for (const shared of parts.flatMap(({ polygon }) => polygon)) {
    const index = shared.findIndex((vertex, position) => position > 0
      && ((isSame(shared[position - 1]!, from) && isSame(vertex, to)) || (isSame(shared[position - 1]!, to) && isSame(vertex, from))))
    if (index > 0) {
      shared.splice(index, 0, point)
    }
  }
  return point
}

// The vertices of a closed ring from one of them to another, both included
function pathBetween(ring: Ring, from: Position, to: Position): Ring {
  const open = ring.slice(0, -1)
  const start = open.findIndex(vertex => isSame(vertex, from))
  const turned = [...open.slice(start), ...open.slice(0, start)]
  return turned.slice(0, turned.findIndex(vertex => isSame(vertex, to)) + 1)
}

/** The polygons of a geometry with their owner, whose rings are copies that a cut can change */
export function partsOf(owner: string, geometry: AreaGeometry | null): Part[] {
  return polygonsOf(geometry).map(polygon => ({ owner, polygon: polygon.map(ring => [...ring]) }))
}

/** Gives another owner the area that a line separates from a country. The parts change in place */
export function cut(parts: Part[], { id, country, inside, line }: Cut, to: string): void {
  const host = parts.find(({ owner, polygon }) => owner === country && holds(polygon, inside))
  if (!host) {
    throw new CutError(`The country ${country} does not hold the area of the line ${id}`)
  }
  const [outer, ...holes] = host.polygon as [Ring, ...Ring[]]
  const [first, last] = [line[0]!, line.at(-1)!].map(end => endVertex(end, outer, parts, id)) as [Position, Position]
  const between = line.slice(1, -1)
  const sides = [
    [...pathBetween(outer, first, last), ...[...between].reverse(), first],
    [...pathBetween(outer, last, first), ...between, last],
  ]
  const [area, rest] = holds([sides[0]!], inside) ? sides : [...sides].reverse()
  const withHoles = (side: Ring) => [side, ...holes.filter(hole => holds([side], hole[0]!))]
  parts.splice(parts.indexOf(host), 1, { owner: country, polygon: withHoles(rest!) }, { owner: to, polygon: withHoles(area!) })
}

/** The geometry of each owner. Those of the changed ones merge, without the borders between their own polygons */
export function geometriesByOwner(parts: readonly Part[], changed: ReadonlySet<string>): Map<string, AreaGeometry> {
  const shared = topology({ parts: {
    type: 'FeatureCollection',
    features: parts.map(({ owner, polygon }) => ({ type: 'Feature', properties: { owner }, geometry: { type: 'Polygon', coordinates: polygon } })),
  } } as Record<string, GeoJSON.FeatureCollection>)
  const polygons = (shared.objects.parts as unknown as { geometries: Polygon<{ owner: string }>[] }).geometries

  return new Map([...new Set(parts.map(({ owner }) => owner))].map((id): [string, AreaGeometry] => {
    if (changed.has(id)) {
      return [id, rewindToD3(merge(shared, polygons.filter(({ properties }) => properties?.owner === id)) as AreaGeometry)]
    }
    // An owner that no cut touches keeps its polygons, with the vertices that the ends of the lines add to its borders
    const own = parts.filter(({ owner }) => owner === id).map(({ polygon }) => polygon)
    return [id, own.length === 1 ? { type: 'Polygon', coordinates: own[0]! } : { type: 'MultiPolygon', coordinates: own }]
  }))
}
