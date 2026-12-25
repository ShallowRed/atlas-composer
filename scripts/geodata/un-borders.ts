import type { Polygon } from 'topojson-specification'
import type { AreaGeometry, Position, Ring } from '../../packages/preset-library/src/rewind.js'
import type { TerritoryFeature } from '../../packages/preset-library/src/territories.js'
import { merge } from 'topojson-client'
import { topology } from 'topojson-server'
import { holds, kilometers, nearestOnEdge, polygonsOf } from '#scripts/geodata/polygons'
import { rewindToD3 } from '../../packages/preset-library/src/rewind.js'

/** A line of configs/un-borders.json, which separates an area from the country of Natural Earth that holds it */
export interface CutLine {
  type: 'Feature'
  properties: {
    id: string
    /** Id of the country that the line cuts */
    country: string
    /** A place of the area that the line separates */
    inside: [number, number]
    /** Area of the piece of Natural Earth that gives the line */
    areaKm2: number
    source: string
  }
  geometry: { type: 'LineString', coordinates: Position[] }
}

export interface CutLines { features: readonly CutLine[] }

interface Attachment {
  /** The country that takes the area, by its id, or the area drawn on its own, by its name */
  to: string
  /** Lines whose area leaves its country */
  lines?: readonly string[]
  /** Countries of Natural Earth taken whole */
  countries?: readonly string[]
  /** Detached polygons of a country that fit in a box */
  polygons?: { country: string, box: readonly [west: number, south: number, east: number, north: number] }
}

// Read on 2026-12-25 on the map Clear Map of the United Nations, layer 110:
// https://geoservices.un.org/arcgis/rest/services/ClearMap_WebTopo/MapServer
// No outline comes from the United Nations, whose terms exclude a commercial use
const ATTACHMENTS: readonly Attachment[] = [
  { to: '688', countries: ['Kosovo'] },
  { to: '706', countries: ['Somaliland'] },
  { to: '196', countries: ['N. Cyprus'] },
  { to: '480', countries: ['086'] },
  { to: '804', polygons: { country: '643', box: [32.4, 44.3, 36.7, 46.3] } },
  { to: '732', lines: ['western-sahara'] },
  { to: '760', lines: ['golan'] },
  { to: '728', lines: ['ilemi'] },
  { to: '729', lines: ['halaib'] },
  { to: '818', lines: ['bir-tawil'] },
  // The status of these areas is undetermined on the map of the United Nations
  { to: 'Jammu and Kashmir', lines: ['jammu-kashmir', 'gilgit-baltistan'], countries: ['Siachen Glacier'] },
  { to: 'Aksai Chin', lines: ['aksai-chin'] },
  { to: 'Arunachal Pradesh', lines: ['arunachal-pradesh'] },
  { to: 'Abyei', lines: ['abyei'] },
  { to: 'Kunashir, Shikotan and Habomai', polygons: { country: '643', box: [145.3, 43.3, 147, 44.7] } },
]

// An end of a line takes the nearest vertex of the country up to this distance, and becomes a vertex of its nearest edge beyond
const VERTEX_DISTANCE_KM = 1
const FARTHEST_END_KM = 3

interface Part {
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
    throw new Error(`The line ${line} ends ${kilometers(end, point).toFixed(1)} km away from the border of the country that it cuts`)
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

function cut(parts: Part[], { properties: { id, country, inside }, geometry }: CutLine, to: string): void {
  const host = parts.find(({ owner, polygon }) => owner === country && holds(polygon, inside))
  if (!host) {
    throw new Error(`The country ${country} does not hold the area of the line ${id}`)
  }
  const [outer, ...holes] = host.polygon as [Ring, ...Ring[]]
  const [first, last] = [geometry.coordinates[0]!, geometry.coordinates.at(-1)!].map(end => endVertex(end, outer, parts, id)) as [Position, Position]
  const between = geometry.coordinates.slice(1, -1)
  const sides = [
    [...pathBetween(outer, first, last), ...[...between].reverse(), first],
    [...pathBetween(outer, last, first), ...between, last],
  ]
  const [area, rest] = holds([sides[0]!], inside) ? sides : [...sides].reverse()
  const withHoles = (side: Ring) => [side, ...holes.filter(hole => holds([side], hole[0]!))]
  parts.splice(parts.indexOf(host), 1, { owner: country, polygon: withHoles(rest!) }, { owner: to, polygon: withHoles(area!) })
}

function fitsIn(polygon: Ring[], [west, south, east, north]: readonly [number, number, number, number]): boolean {
  return polygon[0]!.every(([longitude, latitude]) => longitude! >= west && longitude! <= east && latitude! >= south && latitude! <= north)
}

function move(parts: Part[], from: string, to: string, isMoved: (polygon: Ring[]) => boolean = () => true): void {
  const moved = parts.filter(({ owner, polygon }) => owner === from && isMoved(polygon))
  if (moved.length === 0) {
    throw new Error(`No polygon of ${from} for ${to}`)
  }
  moved.forEach(part => part.owner = to)
}

/**
 * The countries of the world as the maps of the United Nations attach them, from those of Natural Earth at 50m: same coasts,
 * same common borders, and the lines of configs/un-borders.json inside the countries that they cut.
 */
export function countriesOfUnMaps(countries: readonly TerritoryFeature[], lines: CutLines, attachments: readonly Attachment[] = ATTACHMENTS): TerritoryFeature[] {
  const parts: Part[] = countries.flatMap(country => polygonsOf(country.geometry).map(polygon => ({ owner: country.id, polygon: polygon.map(ring => [...ring]) })))
  const lineById = new Map(lines.features.map(line => [line.properties.id, line]))
  const changed = new Set<string>()

  for (const { to, lines: ids = [], countries: whole = [], polygons } of attachments) {
    for (const id of ids) {
      const line = lineById.get(id)
      if (!line) {
        throw new Error(`configs/un-borders.json has no line ${id}`)
      }
      cut(parts, line, to)
      changed.add(line.properties.country)
    }
    whole.forEach(country => move(parts, country, to))
    if (polygons) {
      move(parts, polygons.country, to, polygon => fitsIn(polygon, polygons.box))
      changed.add(polygons.country)
    }
    changed.add(to)
  }

  const shared = topology({ parts: {
    type: 'FeatureCollection',
    features: parts.map(({ owner, polygon }) => ({ type: 'Feature', properties: { owner }, geometry: { type: 'Polygon', coordinates: polygon } })),
  } } as Record<string, GeoJSON.FeatureCollection>)
  const polygons = (shared.objects.parts as unknown as { geometries: Polygon<{ owner: string }>[] }).geometries
  const known = new Map(countries.map(country => [country.id, country]))

  return [...new Set(parts.map(({ owner }) => owner))].map((id) => {
    const country = known.get(id)
    const own = parts.filter(({ owner }) => owner === id).map(({ polygon }) => polygon)
    // A country that no attachment touches keeps its polygons, with the vertices that the ends of the lines add to its borders
    const geometry: AreaGeometry = changed.has(id)
      ? rewindToD3(merge(shared, polygons.filter(({ properties }) => properties?.owner === id)) as AreaGeometry)
      : own.length === 1 ? { type: 'Polygon', coordinates: own[0]! } : { type: 'MultiPolygon', coordinates: own }
    return { type: 'Feature', id, properties: country?.properties ?? { id, code: `WD-${id}`, iso: '', name: id }, geometry }
  })
}
