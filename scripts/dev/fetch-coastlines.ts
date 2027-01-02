#!/usr/bin/env node

/**
 * Writes the coasts of the territories made of islands to configs/coastlines.json.
 *
 * Source: USGS Global Islands (Sayre, 2023, https://doi.org/10.5066/P91ZCSGM), in the public domain. The islands that the
 * USGS did not draw keep the polygons of Natural Earth, and three archipelagos smaller than the pixels of the USGS come from
 * OpenStreetMap.
 *
 * Usage:
 *   pnpm geodata:coastlines [<code>...]
 */

import type { Polygon, Topology } from 'topojson-specification'
import type { MultiPolygonGeometry, Position, Ring } from '../../packages/preset-library/src/rewind.js'
import { readFile, writeFile } from 'node:fs/promises'
import process from 'node:process'
import { setTimeout as wait } from 'node:timers/promises'
import { geoArea, geoCentroid, geoContains, geoDistance } from 'd3-geo'
import { feature } from 'topojson-client'
import { topology } from 'topojson-server'
import { presimplify, simplify, sphericalTriangleArea } from 'topojson-simplify'
import { logger } from '#scripts/utils/logger'
import { readWorldData } from '#scripts/utils/ne-data'
import {
  alignAntimeridianHalves,
  duplicatesHoleOf,
  listCoastGeometryErrors,
  pointStrictlyInPolygon,
  polygonsCrossingOf,
  ringCrossingOf,
  tidyAntimeridianRing,
  trimOverlappingPolygon,
  untangleRing,
} from '../../packages/preset-library/src/geometry-validity.js'
import { EARTH_RADIUS_KM } from '../../packages/preset-library/src/polygons.js'
import { cleanRing, hasArea, rewindToD3, ringHasArea, signedArea } from '../../packages/preset-library/src/rewind.js'

const OUTPUT = 'configs/coastlines.json'
const SERVICE = 'https://services.arcgis.com/v01gqwM5QqNysAAi/arcgis/rest/services/Global_Islands/FeatureServer'
const OPENSTREETMAP = 'https://api.openstreetmap.org/api/0.6/way'

const SMALLEST_ISLAND_KM2 = 0.2
// The area of the largest triangle that the simplification removes: this area, and at most this share of the island
const SIMPLIFICATION_KM2 = 0.04
const SIMPLIFICATION_SHARE = 0.005
const MOST_CROSSINGS = 50
// In degrees: 100 m
const ANTIMERIDIAN_MARGIN = 0.001
const LARGEST_AREA_GAP = 0.05
const COORDINATE_DECIMALS = 5

type Source = 'USGS' | 'OpenStreetMap' | 'Natural Earth'
type Extent = [min: number, max: number]
type Zone = [west: number, south: number, east: number, north: number]

interface Island {
  polygon: Ring[]
  drawnByUsgs: boolean
}

interface CountryPolygon {
  country: string
  polygon: Ring[]
}

interface Coast {
  type: 'Feature'
  properties: { code: string, sources: Source[], atEveryResolution?: true }
  geometry: MultiPolygonGeometry
}

interface SimplifiableIsland {
  weighted: Topology<{ island: Polygon }>
  threshold: number
  rings: Ring[]
}

// The country of each territory in Natural Earth, the zone that holds its islands, whose west is east of its east across the
// antimeridian, and the territory whose zone is left out of it
const TERRITORIES: Record<string, { country: string, zone: Zone, without?: string }> = {
  'BR-FN': { country: '076', zone: [-32.6, -4, -32.25, -3.7] },
  'BR-SPP': { country: '076', zone: [-29.55, 0.7, -29.2, 1.05] },
  'BR-TMV': { country: '076', zone: [-29.5, -20.7, -28.7, -20.35] },
  'CK': { country: '184', zone: [-166.2, -22.2, -157, -8.8] },
  'CL-IP': { country: '152', zone: [-109.6, -27.4, -109.1, -26.9] },
  'CV': { country: '132', zone: [-25.5, 14.6, -22.5, 17.4] },
  'EC-W': { country: '218', zone: [-91.8, -1.6, -89.1, 0.3] },
  'ES-CN': { country: '724', zone: [-18.3, 27.5, -13.3, 29.5] },
  'FJ-CR': { country: '242', zone: [174.4, -21.9, 174.8, -21.5] },
  'FJ-MAIN': { country: '242', zone: [176.9, -20.9, -178.1, -15.9] },
  'FJ-R': { country: '242', zone: [176.8, -12.7, 177.3, -12.3] },
  'FM': { country: '583', zone: [137.3, 0.9, 163.2, 10.2] },
  'FR-BL': { country: '652', zone: [-63.05, 17.75, -62.65, 18.05] },
  'FR-GP': { country: '250', zone: [-61.91, 15.73, -60.8, 16.62] },
  'FR-MQ': { country: '250', zone: [-61.33, 14.29, -60.65, 14.98] },
  'FR-NC': { country: '540', zone: [162.9, -23.1, 168.6, -19.4] },
  'FR-PF': { country: '258', zone: [-154.1, -28.1, -133.9, -6.9] },
  'FR-PM': { country: '666', zone: [-56.52, 46.65, -56.03, 47.25] },
  'FR-RE': { country: '250', zone: [55.1, -21.5, 55.97, -20.75] },
  'FR-TF': { country: '260', zone: [38.9, -50.1, 77.1, -36.9] },
  'FR-WF': { country: '876', zone: [-178.3, -14.5, -176, -13.1] },
  'FR-YT': { country: '250', zone: [44.88, -13.1, 45.4, -12.54] },
  'GQ-AN': { country: '226', zone: [5.55, -1.5, 5.7, -1.38] },
  'GQ-BI': { country: '226', zone: [8.35, 3.15, 9, 3.85] },
  'JP-DOK': { country: '410', zone: [131.8, 37.2, 131.95, 37.3] },
  'JP-KUR': { country: '643', zone: [145.2, 43.2, 149.1, 45.7] },
  'JP-OGA': { country: '392', zone: [141.9, 26.4, 142.4, 27.9] },
  'JP-RYU': { country: '392', zone: [122.8, 23.9, 131.5, 30.2], without: 'JP-SEN' },
  'JP-SEN': { country: '392', zone: [123.3, 25.5, 124.8, 26.1] },
  'KI-BA': { country: '296', zone: [169.4, -1, 169.7, -0.7] },
  'KI-G': { country: '296', zone: [172.6, -2.8, 177, 3.4] },
  'KI-LN': { country: '296', zone: [-160.6, 1.6, -157, 4.9] },
  'KI-LS': { country: '296', zone: [-156.1, -11.6, -150.1, -3.9] },
  'KI-P': { country: '296', zone: [-174.7, -4.9, -170.5, -2.6] },
  'KM': { country: '174', zone: [43.1, -12.5, 44.7, -11.2] },
  'MH': { country: '584', zone: [160.7, 4.4, 172.3, 14.8] },
  'MT': { country: '470', zone: [14, 35.7, 14.7, 36.2] },
  'MU': { country: '480', zone: [57.1, -20.7, 58, -19.8] },
  'NL-BQ1': { country: '528', zone: [-68.55, 11.89, -68.06, 12.44] },
  'NL-BQ2': { country: '528', zone: [-63.37, 17.5, -63.1, 17.76] },
  'NL-BQ3': { country: '528', zone: [-63.12, 17.34, -62.82, 17.65] },
  'NO-22': { country: '578', zone: [-9.3, 70.7, -7.8, 71.3] },
  'NR': { country: '520', zone: [166.8, -0.6, 167, -0.4] },
  'NU': { country: '570', zone: [-170, -19.2, -169.7, -18.9] },
  'NZ-CIT': { country: '554', zone: [-177, -44.5, -176, -43.6] },
  'NZ-SUB': { country: '554', zone: [165.7, -52.8, 169.4, -50.4] },
  'PN': { country: '612', zone: [-130.8, -25.1, -124.7, -23.9] },
  'PT-20': { country: '620', zone: [-32.1, 36.4, -24.4, 40.1] },
  'PT-30': { country: '620', zone: [-17.6, 32.3, -16.1, 33.3] },
  'PW': { country: '585', zone: [131, 2.8, 134.8, 8.2] },
  'SC': { country: '690', zone: [55.1, -5, 56.1, -4.1] },
  'ST': { country: '678', zone: [6.4, -0.1, 7.6, 1.8] },
  'TO': { country: '776', zone: [-176.3, -22.4, -173.6, -15.5] },
  'TV': { country: '798', zone: [176, -10.8, 179.9, -5.6] },
  'US-AS': { country: '016', zone: [-170.94, -14.48, -170.46, -14.15] },
  'US-GU': { country: '316', zone: [144.52, 13.14, 145.06, 13.76] },
  'US-HI': { country: '840', zone: [-160.35, 18.8, -154.7, 22.34] },
  'US-MP': { country: '580', zone: [145.01, 14.01, 145.97, 18.91] },
  'US-PR': { country: '630', zone: [-68.04, 17.82, -65.1, 18.63] },
  'US-VI': { country: '850', zone: [-65.15, 17.5, -64.45, 18.49] },
  'WS': { country: '882', zone: [-172.9, -14.1, -171.3, -13.4] },
  'ZA-PE': { country: '710', zone: [37.4, -47.1, 38.1, -46.4] },
}

// The closed coastlines of OpenStreetMap for the archipelagos that the USGS lacks, which Natural Earth draws kilometers away from their place
const OPENSTREETMAP_WAYS: Record<string, number[]> = {
  'BR-SPP': [35479074, 35479075, 35479076, 35479078, 35479080],
  'FJ-CR': [1145121397],
  'JP-DOK': [456788679, 456788681, 456788710, 456788796],
}

// The islands of the USGS to replace with those of Natural Earth, by a point inside: its east half of Taveuni ends 1.4 km before the
// antimeridian, and it draws only the southern islet of Onotoa
const MISDRAWN_BY_USGS: Record<string, [number, number][]> = {
  'FJ-MAIN': [[-179.95, -16.85]],
  'KI-G': [[175.578, -1.947]],
}

// The islands that Natural Earth lacks at 10m and whose nearest polygon belongs to another country, by a point inside: Tanfilyev
// and Anuchina, in the Habomai Islands
const MISSING_FROM_COUNTRY: Record<string, [number, number][]> = {
  'JP-KUR': [[145.92, 43.44], [146, 43.37]],
}

// The islands that Natural Earth lacks at 10m and that the service holds under another license, by a point inside: the islets of
// Caroline, then McKean, Birnie and Rawaki. The coast leaves them out
const WITHOUT_FREE_COAST: Record<string, [number, number][]> = {
  'KI-LS': [[-150.2284, -10.0032], [-150.2024, -9.9235], [-150.2056, -9.9292], [-150.2287, -9.9882], [-150.2155, -9.9674], [-150.2116, -9.953]],
  'KI-P': [[-174.123, -3.595], [-171.517, -3.585], [-170.712, -3.721]],
}

function areaOf(polygon: Ring[]): number {
  return geoArea({ type: 'Polygon', coordinates: polygon }) * EARTH_RADIUS_KM ** 2
}

function centroidOf(polygon: Ring[]): [number, number] {
  return geoCentroid({ type: 'Polygon', coordinates: polygon })
}

function totalArea(polygons: Ring[][]): number {
  return polygons.reduce((sum, polygon) => sum + areaOf(polygon), 0)
}

function isInZone([longitude, latitude]: [number, number], [west, south, east, north]: Zone): boolean {
  const inLongitudes = west <= east ? longitude >= west && longitude <= east : longitude >= west || longitude <= east
  return inLongitudes && latitude >= south && latitude <= north
}

function boxesOf([west, south, east, north]: Zone): Zone[] {
  return west <= east ? [[west, south, east, north]] : [[west, south, 180, north], [-180, south, east, north]]
}

async function readJson(url: string): Promise<any> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await fetch(url)
    const body = response.ok ? await response.json() as any : { error: { code: response.status } }
    if (!body.error) {
      return body
    }
    // The service of the USGS answers 429 after 60 heavy requests in a minute
    await wait(body.error.code === 429 ? 62_000 : 5_000)
  }
  throw new Error(`No answer from ${url}`)
}

// d3-geo joins the two halves of an island only along the antimeridian: the service cuts them a few meters before it, and
// Natural Earth gives some points of the west half the longitude -180. Keeping only the two ends of each run along ±180°
// avoids collinear fold-backs after snapping
function cutOnAntimeridian(polygon: Ring[]): Ring[] {
  const side = Math.sign(centroidOf(polygon)[0])
  return polygon.map((ring) => {
    const snapped = ring.map(([longitude, latitude]) => [180 - Math.abs(longitude!) < ANTIMERIDIAN_MARGIN ? side * 180 : longitude!, latitude!])
    return tidyAntimeridianRing(snapped)
  }).filter(ringHasArea)
}

async function readIslands(zone: Zone): Promise<Island[]> {
  const islands = new Map<string, Island[]>()
  for (const box of boxesOf(zone)) {
    // Layer 0 holds the islands larger than 1 km², layer 1 the smaller ones
    for (const layer of [0, 1]) {
      const query = new URLSearchParams({
        where: `IslandArea >= ${SMALLEST_ISLAND_KM2}`,
        geometry: box.join(),
        geometryType: 'esriGeometryEnvelope',
        inSR: '4326',
        outSR: '4326',
        outFields: 'OBJECTID_1,Linework_S',
        orderByFields: 'OBJECTID_1',
        maxAllowableOffset: '0.0003',
        geometryPrecision: String(COORDINATE_DECIMALS),
        f: 'geojson',
      })
      const answer = await readJson(`${SERVICE}/${layer}/query?${query}`)
      if (answer.exceededTransferLimit || answer.properties?.exceededTransferLimit) {
        throw new Error(`The service truncated the islands of ${box.join()}`)
      }
      for (const { properties, geometry } of answer.features) {
        const { coordinates } = rewindToD3(geometry)
        const polygons = ((geometry.type === 'Polygon' ? [coordinates] : coordinates) as Ring[][])
          .map(cutOnAntimeridian)
          .filter(hasArea)
        islands.set(`${layer}/${properties.OBJECTID_1}`, polygons.map(polygon => ({ polygon, drawnByUsgs: properties.Linework_S.startsWith('USGS') })))
      }
      await wait(1_200)
    }
  }
  return [...islands.values()].flat().filter(({ polygon }) => areaOf(polygon) >= SMALLEST_ISLAND_KM2 && isInZone(centroidOf(polygon), zone))
}

function countryPolygonsOf(world: Topology): CountryPolygon[] {
  const { features } = feature(world, world.objects.countries!) as GeoJSON.FeatureCollection
  return features.flatMap(({ id, geometry }) => {
    const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? geometry.coordinates : []
    // d3-geo reads a flat ring or a reversed one as nearly the whole sphere, which would contain every island
    const { coordinates } = rewindToD3({ type: 'MultiPolygon', coordinates: polygons.filter(hasArea) }) as MultiPolygonGeometry
    return coordinates.map(polygon => ({ country: String(id), polygon }))
  })
}

function nearestCountry(polygon: Ring[], countries: CountryPolygon[]): string {
  const centroid = centroidOf(polygon)
  let nearest = { country: '', distance: Infinity }
  for (const candidate of countries) {
    const distance = geoContains({ type: 'Polygon', coordinates: candidate.polygon }, centroid)
      ? 0
      : Math.min(...candidate.polygon[0]!.map(vertex => geoDistance(vertex as [number, number], centroid)))
    if (distance < nearest.distance) {
      nearest = { country: candidate.country, distance }
    }
  }
  return nearest.country
}

function extentOf(values: number[]): Extent {
  return [Math.min(...values), Math.max(...values)]
}

function rounded(polygon: Ring[]): Ring[] {
  return polygon.map(ring => cleanRing(tidyAntimeridianRing(ring
    .map(position => position.map(value => Number(value.toFixed(COORDINATE_DECIMALS))))))).filter(ringHasArea)
}

function keepAround(weighted: Topology<{ island: Polygon }>, points: Position[]): boolean {
  const [[west, east], [south, north]] = [0, 1].map(axis => extentOf(points.map(position => position[axis]!))) as [Extent, Extent]
  const margin = Math.max(east - west, north - south)
  let locked = false
  for (const point of weighted.arcs.flat()) {
    if (point[2] !== Infinity && point[0]! >= west - margin && point[0]! <= east + margin && point[1]! >= south - margin && point[1]! <= north + margin) {
      point[2] = Infinity
      locked = true
    }
  }
  return locked
}

// A simplification can make a ring cross itself on a narrow bay: every point around the crossing then stays
function prepareSimplified(polygon: Ring[]): SimplifiableIsland {
  const outlines = [polygon[0]!, ...polygon.slice(1).filter(hole => areaOf([[...hole].reverse()]) >= SMALLEST_ISLAND_KM2)]
  const island: GeoJSON.Polygon = { type: 'Polygon', coordinates: outlines }
  const weighted = presimplify(topology({ island }) as Topology<{ island: Polygon }>, sphericalTriangleArea)
  for (const point of weighted.arcs.flat()) {
    if (Math.abs(point[0]!) === 180) {
      point[2] = Infinity
    }
  }
  const threshold = Math.min(SIMPLIFICATION_KM2, areaOf(polygon) * SIMPLIFICATION_SHARE) / EARTH_RADIUS_KM ** 2
  const state: SimplifiableIsland = { weighted, threshold, rings: [] }
  refineSelfCrossings(state, polygon)
  return state
}

function refineSelfCrossings(state: SimplifiableIsland, sourcePolygon: Ring[]): void {
  for (let attempt = 0; attempt < MOST_CROSSINGS; attempt++) {
    const coarser = simplify(state.weighted, state.threshold)
    const rings = rounded(feature(coarser, coarser.objects.island).geometry.coordinates)
    const crossing = rings.map(ringCrossingOf).find(ends => ends !== undefined)
    if (!crossing) {
      state.rings = rings
      return
    }
    if (!keepAround(state.weighted, crossing)) {
      break
    }
  }
  throw new Error(`The coast near ${centroidOf(sourcePolygon).join()} still crosses itself`)
}

function resolveInterPolygonCrossings(drawn: SimplifiableIsland[], sourcePolygons: Ring[][], undrawn: Ring[][]): Ring[][] {
  const all = (): Ring[][] => [...drawn.map(item => item.rings), ...undrawn]

  // First try locking vertices of USGS polygons around any inter-polygon crossing so simplification stays clear
  for (let attempt = 0; attempt < MOST_CROSSINGS; attempt++) {
    const polygons = all()
    let refined = false
    for (let i = 0; i < polygons.length && !refined; i++) {
      for (let j = i + 1; j < polygons.length && !refined; j++) {
        const crossing = polygonsCrossingOf(polygons[i]!, polygons[j]!)
        if (!crossing) {
          continue
        }
        const lockedI = i < drawn.length && keepAround(drawn[i]!.weighted, crossing)
        const lockedJ = j < drawn.length && keepAround(drawn[j]!.weighted, crossing)
        if (lockedI) {
          refineSelfCrossings(drawn[i]!, sourcePolygons[i]!)
        }
        if (lockedJ) {
          refineSelfCrossings(drawn[j]!, sourcePolygons[j]!)
        }
        refined = lockedI || lockedJ
      }
    }
    if (!refined) {
      break
    }
  }

  // Fallback for residual overlaps (such as USGS against a coarser Natural Earth island or touching raw USGS polygons)
  const resolved = all().filter(hasArea)
  let changed = true
  while (changed) {
    changed = false
    for (let i = 0; i < resolved.length && !changed; i++) {
      for (let j = i + 1; j < resolved.length && !changed; j++) {
        const polyI = resolved[i]!
        const polyJ = resolved[j]!
        const overlaps = polygonsCrossingOf(polyI, polyJ) !== undefined
          || polyI[0]!.slice(0, -1).some(point => pointStrictlyInPolygon(point, polyJ))
          || polyJ[0]!.slice(0, -1).some(point => pointStrictlyInPolygon(point, polyI))
        if (!overlaps) {
          continue
        }
        const areaI = Math.abs(signedArea(polyI[0]!))
        const areaJ = Math.abs(signedArea(polyJ[0]!))
        const [smallIdx, largeIdx] = areaI <= areaJ ? [i, j] : [j, i]
        const trimmed = trimOverlappingPolygon(resolved[smallIdx]!, resolved[largeIdx]!)
        if (trimmed) {
          resolved[smallIdx] = trimmed
        }
        else {
          resolved.splice(smallIdx, 1)
        }
        changed = true
      }
    }
  }
  return resolved
}

// The polygons of Natural Earth for the islands that the USGS did not draw: those whose nearest island of the service has another author
function undrawnIslands(country: string, zone: Zone, islands: Island[], countries: CountryPolygon[]): Ring[][] {
  const centers = islands.map(({ polygon, drawnByUsgs }) => ({ center: centroidOf(polygon), drawnByUsgs }))
  if (centers.every(({ drawnByUsgs }) => drawnByUsgs)) {
    return []
  }
  return countries
    .filter(candidate => candidate.country === country && isInZone(centroidOf(candidate.polygon), zone))
    .filter(({ polygon }) => {
      const centroid = centroidOf(polygon)
      return !centers.reduce((a, b) => geoDistance(b.center, centroid) < geoDistance(a.center, centroid) ? b : a).drawnByUsgs
    })
    .map(({ polygon }) => rounded(cutOnAntimeridian(polygon)).map(ring => untangleRing(ring)).filter(ringHasArea))
    .filter(hasArea)
}

async function readWays(ways: number[]): Promise<Ring[][]> {
  const polygons: Ring[][] = []
  for (const way of ways) {
    const { elements } = await readJson(`${OPENSTREETMAP}/${way}/full.json`)
    const nodes = new Map<number, Ring[number]>(elements.filter((element: any) => element.type === 'node').map((node: any) => [node.id, [node.lon, node.lat]]))
    polygons.push([elements.find((element: any) => element.type === 'way').nodes.map((id: number) => nodes.get(id)!)])
    await wait(1_000)
  }
  const { coordinates } = rewindToD3({ type: 'MultiPolygon', coordinates: polygons }) as MultiPolygonGeometry
  const drawn = coordinates.map(prepareSimplified)
  return resolveInterPolygonCrossings(drawn, coordinates, [])
}

async function readCoast(code: string, countries: CountryPolygon[]): Promise<Coast> {
  const ways = OPENSTREETMAP_WAYS[code]
  if (ways) {
    const geometry: MultiPolygonGeometry = { type: 'MultiPolygon', coordinates: await readWays(ways) }
    const errors = listCoastGeometryErrors(code, geometry)
    if (errors.length > 0) {
      throw new Error(`Invalid coast geometry for ${code}: ${errors.join('; ')}`)
    }
    return { type: 'Feature', properties: { code, sources: ['OpenStreetMap'], atEveryResolution: true }, geometry }
  }
  const { country, zone, without } = TERRITORIES[code]!
  const isElsewhere = (polygon: Ring[]) => without !== undefined && isInZone(centroidOf(polygon), TERRITORIES[without]!.zone)
  const found = (await readIslands(zone)).filter(({ polygon }) => !isElsewhere(polygon)).map(island => ({ ...island, country: nearestCountry(island.polygon, countries) }))
  const holdsOneOf = (polygon: Ring[], points: [number, number][] = []) => points.some(point => geoContains({ type: 'Polygon', coordinates: polygon }, point))
  const isInCountry = (island: typeof found[number]) => island.country === country || holdsOneOf(island.polygon, MISSING_FROM_COUNTRY[code])
  const filteredIslands = found.filter(island => isInCountry(island) && !holdsOneOf(island.polygon, WITHOUT_FREE_COAST[code])).map(({ polygon, drawnByUsgs }) => ({
    polygon,
    drawnByUsgs: drawnByUsgs && !holdsOneOf(polygon, MISDRAWN_BY_USGS[code]),
  }))
  // USGS Layer 0/1 exports enclosed lakes/lagoons both as holes of the host island and as separate island polygons
  const islands = filteredIslands.filter(({ polygon }, index) =>
    !filteredIslands.some((other, otherIndex) => otherIndex !== index && duplicatesHoleOf(polygon, other.polygon)))
  const undrawn = undrawnIslands(country, zone, islands, countries).filter(polygon => !isElsewhere(polygon))
  // The outline that Natural Earth gives an island can cover an islet of the USGS
  const isCovered = (polygon: Ring[]) => undrawn.some(coordinates => geoContains({ type: 'Polygon', coordinates }, centroidOf(polygon)))
  const drawnSources = islands.filter(({ polygon, drawnByUsgs }) => drawnByUsgs && !isCovered(polygon)).map(({ polygon }) => polygon)
  const drawn = drawnSources.map(prepareSimplified)
  const coordinates = alignAntimeridianHalves(resolveInterPolygonCrossings(drawn, drawnSources, undrawn))

  const [area, expected] = [totalArea(coordinates), totalArea(islands.map(({ polygon }) => polygon))]
  logger.data(code, `${drawn.length} islands of the USGS, ${undrawn.length} of Natural Earth, ${area.toFixed(0)} km² for ${expected.toFixed(0)}`)
  for (const { polygon, country: other } of found.filter(island => !isInCountry(island))) {
    logger.dim(`  Left to the country ${other}: ${areaOf(polygon).toFixed(1)} km² at ${centroidOf(polygon).map(value => value.toFixed(2)).join()}`)
  }
  if (Math.abs(area - expected) > expected * LARGEST_AREA_GAP) {
    throw new Error(`The coast of ${code} covers ${area.toFixed(1)} km², and the islands of the service ${expected.toFixed(1)}`)
  }
  const geometry = rewindToD3({ type: 'MultiPolygon', coordinates }) as MultiPolygonGeometry
  const errors = listCoastGeometryErrors(code, geometry)
  if (errors.length > 0) {
    throw new Error(`Invalid coast geometry for ${code}: ${errors.join('; ')}`)
  }
  return {
    type: 'Feature',
    properties: { code, sources: undrawn.length > 0 ? ['USGS', 'Natural Earth'] : ['USGS'] },
    geometry,
  }
}

async function readWrittenCoasts(): Promise<Coast[]> {
  try {
    return JSON.parse(await readFile(OUTPUT, 'utf8')).features
  }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return []
    }
    throw error
  }
}

async function main(): Promise<void> {
  const codes = process.argv.slice(2)
  const unknown = codes.filter(code => !Object.hasOwn(TERRITORIES, code))
  if (unknown.length > 0) {
    throw new Error(`No zone for ${unknown.join(', ')}`)
  }
  const countries = countryPolygonsOf(await readWorldData('10m'))
  const coasts = new Map((await readWrittenCoasts()).map(coast => [coast.properties.code, coast]))
  for (const code of codes.length > 0 ? codes : Object.keys(TERRITORIES)) {
    coasts.set(code, await readCoast(code, countries))
  }

  // One territory per line, in the order of their codes
  const lines = [...coasts.keys()].sort().map(code => JSON.stringify(coasts.get(code)))
  await writeFile(OUTPUT, `{"$schema":"./schemas/coastlines.schema.json","type":"FeatureCollection","features":[\n${lines.join(',\n')}\n]}\n`)
  logger.success(`Saved ${coasts.size} coasts to ${OUTPUT}`)
}

main().catch((error: unknown) => {
  logger.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
