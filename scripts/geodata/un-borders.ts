import type { Part } from '../../packages/preset-library/src/cut-lines.js'
import type { Position, Ring } from '../../packages/preset-library/src/rewind.js'
import type { TerritoryFeature } from '../../packages/preset-library/src/territories.js'
import { cut, geometriesByOwner, partsOf } from '../../packages/preset-library/src/cut-lines.js'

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
  const parts = countries.flatMap(({ id, geometry }) => partsOf(id, geometry))
  const lineById = new Map(lines.features.map(line => [line.properties.id, line]))
  const changed = new Set<string>()

  for (const { to, lines: ids = [], countries: whole = [], polygons } of attachments) {
    for (const id of ids) {
      const line = lineById.get(id)
      if (!line) {
        throw new Error(`configs/un-borders.json has no line ${id}`)
      }
      const { country, inside } = line.properties
      cut(parts, { id, country, inside, line: line.geometry.coordinates }, to)
      changed.add(country)
    }
    whole.forEach(country => move(parts, country, to))
    if (polygons) {
      move(parts, polygons.country, to, polygon => fitsIn(polygon, polygons.box))
      changed.add(polygons.country)
    }
    changed.add(to)
  }

  const known = new Map(countries.map(country => [country.id, country]))
  return [...geometriesByOwner(parts, changed)].map(([id, geometry]) => (
    { type: 'Feature', id, properties: known.get(id)?.properties ?? { id, code: `WD-${id}`, iso: '', name: id }, geometry }
  ))
}
