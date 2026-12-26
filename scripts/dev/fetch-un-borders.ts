#!/usr/bin/env node

/**
 * Writes to configs/un-borders.json the lines that separate, inside the countries of world-atlas at 50m, the areas that the maps
 * of the United Nations attach elsewhere or draw on their own. scripts/geodata/un-borders.ts attaches these areas.
 *
 * Source: the disputed areas of Natural Earth 5.1.2, in the public domain. No outline comes from the United Nations.
 *
 * Usage:
 *   pnpm geodata:un-borders
 */

import type { Position, Ring } from '../../packages/preset-library/src/rewind.js'
import type { TerritoryFeature } from '../../packages/preset-library/src/territories.js'
import type { CutLine } from '../geodata/un-borders.js'
import { writeFile } from 'node:fs/promises'
import process from 'node:process'
import { geoArea } from 'd3-geo'
import { feature } from 'topojson-client'
import { parseArgs, showHelp } from '#scripts/utils/cli-args'
import { logger } from '#scripts/utils/logger'
import { readWorldData } from '#scripts/utils/ne-data'
import { EARTH_RADIUS_KM, holds, kilometers, nearestOnEdge } from '../../packages/preset-library/src/polygons.js'
import { polygonsOf } from '../../packages/preset-library/src/rewind.js'

const OUTPUT = 'configs/un-borders.json'
// The tag v5.1.2
const REVISION = 'f1890d9f152c896d250a77557a5751a93d494776'
const REPOSITORY = `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${REVISION}/geojson`

const COORDINATE_DECIMALS = 5

const FILES = {
  '50m': 'ne_50m_admin_0_breakaway_disputed_areas',
  '10m': 'ne_10m_admin_0_disputed_areas',
} as const

interface PieceSource {
  /** The country of world-atlas that holds the area, by its ISO 3166-1 numeric code */
  country: string
  /** The name of the piece in Natural Earth, in its field BRK_NAME */
  piece: string
  /** 10m for the pieces that the file at 50m lacks */
  file: keyof typeof FILES
  /** A place of the area */
  inside: [number, number]
  /** Distance to the border of the country below which a point of the piece follows this border, 0.6 km by default */
  borderKm?: number
}

const DEFAULT_BORDER_KM = 0.6

const PIECES: Record<string, PieceSource> = {
  'abyei': { country: '729', piece: 'Abyei', file: '50m', inside: [28.4, 9.77] },
  'aksai-chin': { country: '156', piece: 'Aksai Chin', file: '50m', inside: [79.15, 35.06] },
  'arunachal-pradesh': { country: '356', piece: 'Arunachal Pradesh', file: '50m', inside: [94.3, 28.12] },
  'bir-tawil': { country: '729', piece: 'Bir Tawil', file: '10m', inside: [33.7, 21.87], borderKm: 3 },
  'gilgit-baltistan': { country: '586', piece: 'Gilgit-Baltistan', file: '50m', inside: [74.76, 35.55] },
  // Natural Earth 5 moved the eastern side of the Golan, which leaves with the area: the western side is the line
  'golan': { country: '376', piece: 'Golan Heights', file: '50m', inside: [35.8, 33], borderKm: 3 },
  'halaib': { country: '818', piece: 'Halayib Triangle', file: '10m', inside: [35.6, 22.35], borderKm: 3 },
  'ilemi': { country: '404', piece: 'Ilemi Triangle', file: '50m', inside: [35.4, 5] },
  'jammu-kashmir': { country: '356', piece: 'Jammu and Kashmir', file: '50m', inside: [76.56, 33.77] },
  'western-sahara': { country: '504', piece: 'W. Sahara', file: '50m', inside: [-13, 25] },
}

type Piece = GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon, { BRK_NAME: string, NAME: string }>

async function readPieces(file: string): Promise<Piece[]> {
  const url = `${REPOSITORY}/${file}.geojson`
  logger.dim(`Source: ${url}`)
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`${url} answers ${response.status}`)
  }
  return (await response.json() as { features: Piece[] }).features
}

const kilometersToRing = (point: Position, ring: Ring) => Math.min(...ring.slice(1).map((to, index) => kilometers(point, nearestOnEdge(point, ring[index]!, to))))

// The runs of points of the piece that lie inside the country, away from its border, each with the point before it and the point after it
function linesInside(piece: Ring, country: Ring[], borderKm: number): Ring[] {
  const points = piece.slice(0, -1)
  const isInside = points.map(point => kilometersToRing(point, country[0]!) > borderKm && holds(country, point))
  const start = isInside.findIndex((inside, index) => inside && !isInside.at(index - 1))
  if (start < 0) {
    return []
  }
  const turned = [...points.slice(start), ...points.slice(0, start)]
  const flags = [...isInside.slice(start), ...isInside.slice(0, start)]
  const lines: Ring[] = []
  turned.forEach((point, index) => {
    if (!flags[index]) {
      return
    }
    if (index === 0 || !flags[index - 1]) {
      lines.push([turned.at(index - 1)!])
    }
    lines.at(-1)!.push(point)
    if (!flags[(index + 1) % turned.length]) {
      lines.at(-1)!.push(turned[(index + 1) % turned.length]!)
    }
  })
  return lines
}

function lineOf(id: string, { country, piece: name, file, inside, borderKm = DEFAULT_BORDER_KM }: PieceSource, pieces: Piece[], countries: TerritoryFeature[]): CutLine {
  const piece = pieces.filter(({ properties }) => properties.BRK_NAME === name || properties.NAME === name).flatMap(({ geometry }) => polygonsOf(geometry)).find(polygon => holds(polygon, inside))
  const host = countries.filter(candidate => candidate.id === country).flatMap(({ geometry }) => polygonsOf(geometry)).find(polygon => holds(polygon, inside))
  if (!piece || !host) {
    throw new Error(`${piece ? `The country ${country}` : `No piece ${name} of ${FILES[file]}`} holds the point of ${id}`)
  }
  const [line, ...others] = linesInside(piece[0]!, host, borderKm).sort((a, b) => b.length - a.length)
  if (!line) {
    throw new Error(`The piece ${name} follows the border of the country ${country}: it gives no line`)
  }
  const areaKm2 = Math.round(geoArea({ type: 'Polygon', coordinates: piece }) * EARTH_RADIUS_KM ** 2)
  logger.data(id, `${line.length} points, ${areaKm2} km²`)
  others.forEach(other => logger.dim(`  Left out: a line of ${other.length} points near ${other[1]!.map(value => value.toFixed(2)).join()}`))
  return {
    type: 'Feature',
    properties: { id, country, inside, areaKm2, source: `Natural Earth 5.1.2, ${FILES[file]}` },
    geometry: { type: 'LineString', coordinates: line.map(point => point.slice(0, 2).map(value => Number(value.toFixed(COORDINATE_DECIMALS)))) },
  }
}

async function main(): Promise<void> {
  if (parseArgs().help) {
    showHelp('fetch-un-borders', `Reads the disputed areas of Natural Earth and writes ${OUTPUT}`, 'pnpm geodata:un-borders', { '--help': 'Show this help message' })
    return
  }

  const world = await readWorldData('50m')
  const countries = (feature(world, world.objects.countries!) as unknown as { features: TerritoryFeature[] }).features.filter(({ geometry }) => geometry)
  const pieces = { '50m': await readPieces(FILES['50m']), '10m': await readPieces(FILES['10m']) }

  // One line per area, in the order of their names
  const lines = Object.entries(PIECES).map(([id, source]) => JSON.stringify(lineOf(id, source, pieces[source.file], countries)))
  await writeFile(OUTPUT, `{"$schema":"./schemas/un-borders.schema.json","type":"FeatureCollection","features":[\n${lines.join(',\n')}\n]}\n`)
  logger.success(`Saved ${lines.length} lines to ${OUTPUT}`)
}

main().catch((error: unknown) => {
  logger.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
