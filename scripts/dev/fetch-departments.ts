#!/usr/bin/env node

/**
 * Writes the boundaries between the departments of the Hexagon and Corsica to src/public/france-departments.json, which the site
 * loads when the person shows the departments.
 *
 * Source: IGN, ADMIN EXPRESS COG CARTO PE 2026, Licence Ouverte 2.0
 * (https://www.data.gouv.fr/datasets/admin-express-admin-express-cog-admin-express-cog-carto-admin-express-cog-carto-pe-admin-express-cog-carto-plus-pe).
 *
 * Usage:
 *   pnpm geodata:departments
 */

import type { MultiLineString, Objects, Topology } from 'topojson-specification'
import type { Position, Ring } from '../../packages/preset-library/src/rewind.js'
import { writeFile } from 'node:fs/promises'
import process from 'node:process'
import { feature, mesh } from 'topojson-client'
import { topology } from 'topojson-server'
import { presimplify, simplify } from 'topojson-simplify'
import { loadConfig } from '#scripts/config/loader'
import { prepareAtlasData } from '#scripts/geodata/prepare'
import { parseArgs, showHelp } from '#scripts/utils/cli-args'
import { logger } from '#scripts/utils/logger'
import { readWorldData } from '#scripts/utils/ne-data'
import { holds, kilometers, nearestOnEdge } from '../../packages/preset-library/src/polygons.js'
import { polygonsOf } from '../../packages/preset-library/src/rewind.js'

const OUTPUT = 'src/public/france-departments.json'
const SOURCE = `https://data.geopf.fr/wfs/ows?${new URLSearchParams({
  SERVICE: 'WFS',
  VERSION: '2.0.0',
  REQUEST: 'GetFeature',
  TYPENAMES: 'ADMINEXPRESS-COG-CARTO-PE.2026:departement',
  OUTPUTFORMAT: 'application/json',
  SRSNAME: 'EPSG:4326',
  COUNT: '200',
})}`

const DEPARTMENT_COUNT = 96
// The area of the largest triangle that the simplification removes: at the largest scale of the editor, a pixel covers 0.014 km²
const SIMPLIFICATION_KM2 = 0.005
const GRID_STEPS = 1e5
// The coast of Natural Earth lies up to 4.4 km beyond the end of a boundary, in a bay or an estuary
const LARGEST_GAP_KM = 5
// Length of the boundary beyond the coast, which the map cuts off at the coast that it draws: the first one that does not end on land
const OVERSHOOTS_KM = [0.5, 0.2, 0.05, 0.01]

// Kilometers around the latitude of the center of France, so that the areas of the triangles compare
const KM_PER_LATITUDE = 111.32
const KM_PER_LONGITUDE = KM_PER_LATITUDE * Math.cos(46.5 * Math.PI / 180)

type Department = GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon, { code_insee: string }>

async function readDepartments(): Promise<Department[]> {
  logger.dim(`Source: ${SOURCE}`)
  const response = await fetch(SOURCE)
  if (!response.ok) {
    throw new Error(`The service of the IGN answers ${response.status}`)
  }
  // The codes of Guadeloupe, Martinique, French Guiana, Réunion and Mayotte have three characters
  const departments = (await response.json() as { features: Department[] }).features.filter(({ properties }) => properties.code_insee.length === 2)
  if (departments.length !== DEPARTMENT_COUNT) {
    throw new Error(`The service of the IGN gives ${departments.length} departments of the Hexagon and Corsica, instead of ${DEPARTMENT_COUNT}`)
  }
  return departments
}

function boundariesBetween(departments: Department[]): Ring[] {
  const shared = topology({ departments: { type: 'FeatureCollection', features: departments } as GeoJSON.FeatureCollection }) as Topology<Objects>
  const lines = mesh(shared, shared.objects.departments as never, (a, b) => a !== b).coordinates
  const inKilometers = lines.map(line => line.map(([longitude, latitude]) => [longitude! * KM_PER_LONGITUDE, latitude! * KM_PER_LATITUDE]))
  const simplified = simplify(presimplify(topology({ lines: { type: 'MultiLineString', coordinates: inKilometers } as GeoJSON.MultiLineString }) as Topology<{ lines: MultiLineString }>), SIMPLIFICATION_KM2)
  return feature(simplified, simplified.objects.lines).geometry.coordinates.map(line => line.map(([x, y]) => [x! / KM_PER_LONGITUDE, y! / KM_PER_LATITUDE]))
}

async function readHexagonAndCorsica(): Promise<Ring[][]> {
  const { territories } = prepareAtlasData(await loadConfig('france'), await readWorldData('10m'), { resolution: '10m', created: '', ruleTopology: await readWorldData('50m') })
  const hexagonAndCorsica = territories.features.find(({ properties }) => properties.code === 'FR-MET')
  if (!hexagonAndCorsica) {
    throw new Error('The atlas of France has no territory FR-MET')
  }
  return polygonsOf(hexagonAndCorsica.geometry)
}

// The point that continues a boundary from its end to the coast that the map draws, and beyond
function pointBeyondCoast(end: Position, polygon: Ring[]): Position {
  const coast = polygon.flatMap(ring => ring.slice(1).map((to, index) => nearestOnEdge(end, ring[index]!, to)))
    .reduce((nearest, point) => kilometers(end, point) < kilometers(end, nearest) ? point : nearest)
  const gap = kilometers(end, coast)
  if (gap > LARGEST_GAP_KM) {
    throw new Error(`The boundary that ends at ${end.join()} is ${gap.toFixed(1)} km away from the coast`)
  }
  const candidates = OVERSHOOTS_KM.map((overshoot) => {
    const share = 1 + overshoot / Math.max(gap, 0.01)
    return end.map((value, axis) => value + (coast[axis]! - value) * share)
  })
  return candidates.find(point => !holds(polygon, point)) ?? coast
}

// IGN and Natural Earth draw the coast at different places: a boundary that ends before the coast of the map continues to it
function reachCoast(lines: Ring[], polygons: Ring[][]): { lines: Ring[], extended: number } {
  // A boundary also ends on a point inside another one
  const uses = new Map<string, number>()
  lines.flat().map(String).forEach(point => uses.set(point, (uses.get(point) ?? 0) + 1))
  let extended = 0
  const toCoast = (end: Position): Ring => {
    const polygon = uses.get(String(end)) === 1 && polygons.find(candidate => holds(candidate, end))
    if (!polygon) {
      return []
    }
    extended++
    return [pointBeyondCoast(end, polygon)]
  }
  return { lines: lines.map(line => [...toCoast(line[0]!), ...line, ...toCoast(line.at(-1)!)]), extended }
}

async function main(): Promise<void> {
  if (parseArgs().help) {
    showHelp('fetch-departments', `Reads the departments of the IGN and writes ${OUTPUT}`, 'pnpm geodata:departments', { '--help': 'Show this help message' })
    return
  }

  const { lines, extended } = reachCoast(boundariesBetween(await readDepartments()), await readHexagonAndCorsica())
  await writeFile(OUTPUT, `${JSON.stringify(topology({ departments: { type: 'MultiLineString', coordinates: lines } as GeoJSON.MultiLineString }, GRID_STEPS))}\n`)
  logger.success(`Saved ${lines.length} lines to ${OUTPUT}, ${extended} ends extended to the coast`)
}

main().catch((error: unknown) => {
  logger.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
