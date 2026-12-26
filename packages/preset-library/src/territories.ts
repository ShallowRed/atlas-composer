import type { AreaGeometry, Ring } from './rewind.js'
import { boundsFromArray, isPointInBounds } from '@atlas-composer/projection-core'
import { geoCentroid, geoContains, geoDistance } from 'd3-geo'
import { cut, CutError, geometriesByOwner, partsOf } from './cut-lines.js'
import { crossesAntimeridian, hasArea, polygonsOf, rewindToD3, withoutFlatPolygons } from './rewind.js'

export type { AreaGeometry, MultiPolygonGeometry, PolygonGeometry, Position, Ring } from './rewind.js'

export type NaturalEarthResolution = '10m' | '50m' | '110m'

/** A GeoJSON feature as GeoJSON readers, topojson-client and JSON imports type it */
export interface FeatureInput {
  type?: string
  id?: string | number
  properties?: Readonly<Record<string, unknown>> | null
  geometry: { type: string, coordinates?: unknown } | null
}

/** A feature collection, a single feature or a list of features */
export type FeaturesInput = { features: ReadonlyArray<FeatureInput> } | FeatureInput | ReadonlyArray<FeatureInput>

export type I18NInput = string | { readonly en: string, readonly [locale: string]: string | undefined }

/** An area that a line separates from a country, at the resolutions of Natural Earth whose borders the line fits */
export interface CutInput {
  /** Natural Earth id of the country, which is a territory of the atlas */
  country: string
  /** A place of the area, which tells its side of the line */
  inside: ReadonlyArray<number>
  line: ReadonlyArray<ReadonlyArray<number>>
  resolutions: ReadonlyArray<string>
}

/** The territories of an atlas configuration, such as `@atlas-composer/preset-library/atlases/france` */
export interface TerritoryInput {
  id: string
  code: string
  name: I18NInput
  iso: string
  claimed?: boolean
  bounds: ReadonlyArray<ReadonlyArray<number>>
  extraction?: {
    extractFrom?: string
    polygonIndices?: ReadonlyArray<number>
    duplicateFrom?: string
    cutFrom?: ReadonlyArray<CutInput>
  }
}

export interface AtlasTerritoriesInput {
  /** The territories, or `*` for an atlas of every country */
  territories: string | ReadonlyArray<TerritoryInput>
}

export interface SourceFeature {
  id?: string | number
  properties?: Readonly<Record<string, unknown>> | null
  geometry: AreaGeometry | null
}

/** Features of a Natural Earth topology of world-atlas 2.0.2, identified by their ISO 3166-1 numeric id, or by their name without one */
export interface NaturalEarthSource {
  kind: 'natural-earth'
  resolution: NaturalEarthResolution
  features: SourceFeature[]
  /** The features of the 50m topology, whose polygons the extraction rules count, for a source at another resolution */
  ruleFeatures?: SourceFeature[]
  /** Coasts with the code of a territory in `properties.code`, cut at the antimeridian: those of a code together replace the geometry of its territory */
  coastlines?: SourceFeature[]
}

/** Features of the user, each with the code of a territory of the atlas in `properties.code` */
export interface ByCodeSource {
  kind: 'by-code'
  features: FeaturesInput
}

export type TerritorySource = NaturalEarthSource | ByCodeSource

export interface TerritoryFeature {
  type: 'Feature'
  id: string
  properties: {
    id: string
    code: string
    name: string
    iso: string
    /** Present when several governments claim the territory */
    claimed?: true
  }
  geometry: AreaGeometry
}

/** A polygon of a source at another resolution than 50m that the build leaves out, with the territory of its nearest polygon */
export interface LeftOutPolygon {
  code: string
  centroid: [number, number]
}

export interface BuiltTerritories {
  collection: { type: 'FeatureCollection', features: TerritoryFeature[] }
  /** Features that the atlas `*` leaves out: by their name when they have no geometry, by their code when they have no name */
  skippedFeatures: string[]
  /** Polygons without counterpart in the 50m topology, farther than 50 km from it and outside the bounds of their territory */
  leftOutPolygons: LeftOutPolygon[]
  /**
   * Codes of the territories without polygon: at 50m, such as islands that Natural Earth draws at 10m only, at 110m, which
   * leaves out most islands, and at a resolution that no line of the territory names
   */
  emptyTerritories: string[]
}

export interface TerritoryBuildIssues {
  missingCodes?: string[]
  unknownCodes?: string[]
  outOfRangeIndices?: Array<{ code: string, index: number }>
  antimeridianRings?: string[]
  missingDuplicateSources?: string[]
  /** Codes of the territories with a line that does not cut its country */
  failedCuts?: string[]
  byCodeOnWildcard?: true
  unsupportedResolution?: string
}

export class TerritoryBuildError extends Error {
  constructor(message: string, readonly issues: TerritoryBuildIssues) {
    super(message)
    this.name = 'TerritoryBuildError'
  }
}

const NATURAL_EARTH_RESOLUTIONS: readonly NaturalEarthResolution[] = ['10m', '50m', '110m']

const FINEST_RESOLUTION: NaturalEarthResolution = '10m'

// Degrees by which a polygon may pass the box of the territory it fits in
const BOUNDS_TOLERANCE = 0.1

/** The resolution whose polygons the indices of the extraction rules count */
export const RULES_RESOLUTION: NaturalEarthResolution = '50m'

// A polygon of another resolution without counterpart at 50m stays with its territory up to this distance, in radians
const ATTACHMENT_DISTANCE = 50 / 6371

// Keeps the polygons and multipolygons, the geometries of a territory, and reads any other geometry as none
function toSourceFeatures(input: FeaturesInput): SourceFeature[] {
  const features: ReadonlyArray<FeatureInput> = Array.isArray(input) ? input : 'features' in input ? input.features : [input as FeatureInput]
  return features.map(({ id, properties, geometry }) => ({
    ...(id !== undefined && { id }),
    properties,
    geometry: geometry?.type === 'Polygon' || geometry?.type === 'MultiPolygon' ? geometry as AreaGeometry : null,
  }))
}

/**
 * Builds a Natural Earth source from the features of a topology of world-atlas 2.0.2, such as `topojson.feature(topology, topology.objects.countries)`.
 * At another resolution than 50m, an atlas with extraction rules also needs the features of the 50m topology in `ruleFeatures`.
 * `coastlines`, such as `@atlas-composer/preset-library/coastlines`, replaces the geometry of the territories whose code it holds: at 10m, and at
 * every resolution for a coast whose `atEveryResolution` is true.
 */
export function createNaturalEarthSource(features: FeaturesInput, resolution: string, ruleFeatures?: FeaturesInput, coastlines?: FeaturesInput): NaturalEarthSource {
  const known = NATURAL_EARTH_RESOLUTIONS.find(value => value === resolution)
  if (!known) {
    throw new TerritoryBuildError(`Unknown Natural Earth resolution "${resolution}"`, { unsupportedResolution: resolution })
  }
  return {
    kind: 'natural-earth',
    resolution: known,
    features: toSourceFeatures(features),
    ...(ruleFeatures && { ruleFeatures: toSourceFeatures(ruleFeatures) }),
    ...(coastlines && { coastlines: toSourceFeatures(coastlines).filter(({ properties }) => known === FINEST_RESOLUTION || properties?.atEveryResolution === true) }),
  }
}

function localizedName(name: I18NInput, locale: string): string {
  return typeof name === 'string' ? name : (name[locale] ?? name.en)
}

function territoryFeature(territory: TerritoryInput, geometry: AreaGeometry, locale: string): TerritoryFeature {
  return {
    type: 'Feature',
    id: territory.id,
    properties: {
      id: territory.id,
      code: territory.code,
      name: localizedName(territory.name, locale),
      iso: territory.iso,
      ...(territory.claimed && { claimed: true as const }),
    },
    geometry,
  }
}

function fitsInBounds(polygon: Ring[], bounds: TerritoryInput['bounds']): boolean {
  const ring = polygon[0]
  if (!ring || ring.length === 0) {
    return false
  }
  const box = boundsFromArray(bounds as [[number, number], [number, number]])
  return ring.every(([longitude, latitude]) => isPointInBounds(longitude!, latitude!, box, BOUNDS_TOLERANCE))
}

interface NaturalEarthCountry {
  name: string
  geometry: AreaGeometry
}

// One entry per Natural Earth id padded to three digits: the features that share an id, such as Australia and
// Ashmore and Cartier Islands for 036 at 10m and 50m, form one MultiPolygon with the name of the first.
// Natural Earth gives no id to an area without an ISO 3166-1 numeric code, such as Kosovo: its name is its id
function gatherById(features: SourceFeature[]): { countries: Map<string, NaturalEarthCountry>, skippedFeatures: string[] } {
  const countries = new Map<string, NaturalEarthCountry>()
  const skippedFeatures: string[] = []

  for (const feature of features) {
    const name = String(feature.properties?.name ?? '')
    const featureId = String(feature.id ?? name)
    if (featureId === '' || !feature.geometry) {
      skippedFeatures.push(name)
      continue
    }
    const id = featureId.padStart(3, '0')
    const existing = countries.get(id)
    countries.set(id, existing
      ? { name: existing.name || name, geometry: { type: 'MultiPolygon', coordinates: [...polygonsOf(existing.geometry), ...polygonsOf(feature.geometry)] } }
      : { name, geometry: feature.geometry })
  }

  return { countries, skippedFeatures }
}

function buildWorld(source: NaturalEarthSource): BuiltTerritories {
  const { countries, skippedFeatures } = gatherById(source.features)
  const features: TerritoryFeature[] = []

  for (const [id, country] of countries) {
    if (country.name === '') {
      skippedFeatures.push(`WD-${id}`)
      continue
    }
    features.push({
      type: 'Feature',
      id,
      properties: { id, code: `WD-${id}`, iso: '', name: country.name },
      geometry: rewindToD3(withoutFlatPolygons(country.geometry)),
    })
  }

  return { collection: { type: 'FeatureCollection', features }, skippedFeatures, leftOutPolygons: [], emptyTerritories: [] }
}

interface AssignedPolygon {
  polygon: Ring[]
  // Without a code, the polygon belongs to a country that the atlas has no territory for
  code: string | undefined
}

// An area without a country of its own has a composed id, such as 404-ILE
function isCountryId(id: string): boolean {
  return /^\d+$/.test(id)
}

function cutsAt(territory: TerritoryInput, resolution: NaturalEarthResolution): CutInput[] {
  return (territory.extraction?.cutFrom ?? []).filter(({ resolutions }) => resolutions.includes(resolution))
}

// The territories that a resolution may draw no polygon of: at every resolution, the areas whose lines fit the borders of the
// others and that are no country of Natural Earth; at 50m, those without polygonIndices, whose polygons the indices name, and
// their copies; at 110m, which leaves out most islands and whole countries, such as Malta, any of them
function territoriesMaybeEmpty(territories: ReadonlyArray<TerritoryInput>, resolution: NaturalEarthResolution): ReadonlyArray<TerritoryInput> {
  const uncut = territories.filter(territory => territory.extraction?.cutFrom && !isCountryId(territory.id) && cutsAt(territory, resolution).length === 0)
  if (resolution === FINEST_RESOLUTION) {
    return uncut
  }
  if (resolution !== RULES_RESOLUTION) {
    return territories
  }
  const extracted = withoutPolygonIndices(territories)
  const copies = territories.filter(({ extraction }) => extracted.some(({ id, code }) => id === extraction?.duplicateFrom || code === extraction?.duplicateFrom))
  return [...uncut, ...extracted, ...copies]
}

function withoutPolygonIndices(rules: ReadonlyArray<TerritoryInput>): TerritoryInput[] {
  return rules.filter(rule => rule.extraction?.extractFrom && !rule.extraction.polygonIndices)
}

// The extraction rules of a country applied to its polygons at 50m: by index, then by bounds, the rest to the country
function assignByRules(
  parentCode: string | undefined,
  rules: ReadonlyArray<TerritoryInput>,
  polygons: Ring[][],
  outOfRangeIndices: Array<{ code: string, index: number }>,
): AssignedPolygon[] {
  const codeByIndex = new Map<number, string>()

  for (const rule of rules) {
    for (const index of rule.extraction?.polygonIndices ?? []) {
      if (index < 0 || index >= polygons.length) {
        outOfRangeIndices.push({ code: rule.code, index })
        continue
      }
      codeByIndex.set(index, rule.code)
    }
  }

  const byBounds = withoutPolygonIndices(rules)
  return polygons.map((polygon, index) => ({
    polygon,
    code: codeByIndex.get(index) ?? byBounds.find(candidate => fitsInBounds(polygon, candidate.bounds))?.code ?? parentCode,
  }))
}

function asPolygon(coordinates: Ring[]) {
  return { type: 'Polygon' as const, coordinates }
}

/**
 * Gives each polygon of another resolution the territory of the 50m polygon that contains its centroid or, without one,
 * the first territory without polygonIndices whose bounds contain it, or else the territory of the 50m polygon with the
 * nearest vertex. A polygon without counterpart at 50m, farther than ATTACHMENT_DISTANCE and outside the bounds of its
 * territory, such as an islet that Natural Earth draws at 10m only, is left out.
 */
function attachToRules(
  parentCode: string | undefined,
  polygons: Ring[][],
  assigned: AssignedPolygon[],
  withoutIndices: ReadonlyArray<TerritoryInput>,
  boundsOf: (code: string) => TerritoryInput['bounds'],
  leftOutPolygons: LeftOutPolygon[],
): AssignedPolygon[] {
  return polygons.flatMap((polygon) => {
    const centroid = geoCentroid(asPolygon(polygon))
    const container = assigned.find(candidate => geoContains(asPolygon(candidate.polygon), centroid))
    if (container) {
      return [{ polygon, code: container.code }]
    }
    const byBounds = withoutIndices.find(territory => fitsInBounds(polygon, territory.bounds))
    if (byBounds) {
      return [{ polygon, code: byBounds.code }]
    }
    if (assigned.length === 0) {
      return [{ polygon, code: parentCode }]
    }

    let nearest = assigned[0]!
    let distance = Infinity
    for (const candidate of assigned) {
      for (const vertex of candidate.polygon[0] ?? []) {
        const candidateDistance = geoDistance(centroid, vertex as [number, number])
        if (candidateDistance < distance) {
          distance = candidateDistance
          nearest = candidate
        }
      }
    }
    if (nearest.code !== undefined && distance > ATTACHMENT_DISTANCE && !fitsInBounds(polygon, boundsOf(nearest.code))) {
      leftOutPolygons.push({ code: nearest.code, centroid })
      return []
    }
    return [{ polygon, code: nearest.code }]
  })
}

function codeOf({ properties }: SourceFeature): string {
  return String(properties?.code ?? '')
}

function polygonsByCode(features: SourceFeature[]): Map<string, Ring[][]> {
  const polygons = new Map<string, Ring[][]>()
  for (const feature of features) {
    if (feature.geometry) {
      polygons.set(codeOf(feature), [...(polygons.get(codeOf(feature)) ?? []), ...polygonsOf(feature.geometry)])
    }
  }
  return polygons
}

// Gives the territories the areas that their lines separate from the countries, without a border between the polygons of a same territory
function applyCuts(territories: ReadonlyArray<TerritoryInput>, resolution: NaturalEarthResolution, built: Map<string, TerritoryFeature>, locale: string): void {
  const cuts = territories.flatMap(territory => cutsAt(territory, resolution).map(input => ({ code: territory.code, ...input })))
  if (cuts.length === 0) {
    return
  }
  const pad = (id: string) => id.padStart(3, '0')
  const parts = [...built].flatMap(([code, { geometry }]) => partsOf(code, rewindToD3(withoutFlatPolygons(geometry))))
  const changed = new Set<string>()
  const failures: Array<{ code: string, message: string }> = []

  for (const { code, country, inside, line } of cuts) {
    const host = territories.find(({ id }) => pad(id) === pad(country))?.code ?? country
    try {
      cut(parts, { id: code, country: host, inside: [...inside], line: line.map(point => [...point]) }, code)
    }
    catch (error) {
      if (!(error instanceof CutError)) {
        throw error
      }
      failures.push({ code, message: error.message })
    }
    changed.add(host).add(code)
  }
  if (failures.length > 0) {
    throw new TerritoryBuildError(failures.map(({ message }) => message).join('. '), { failedCuts: [...new Set(failures.map(({ code }) => code))] })
  }

  const byCode = new Map(territories.map(territory => [territory.code, territory]))
  for (const [code, geometry] of geometriesByOwner(parts, changed)) {
    built.set(code, territoryFeature(byCode.get(code)!, geometry, locale))
  }
}

function buildFromNaturalEarth(
  territories: ReadonlyArray<TerritoryInput>,
  source: NaturalEarthSource,
  locale: string,
): { features: TerritoryFeature[], leftOutPolygons: LeftOutPolygon[] } {
  const hasRules = territories.some(territory => territory.extraction?.extractFrom)
  if (hasRules && source.resolution !== RULES_RESOLUTION && !source.ruleFeatures) {
    throw new TerritoryBuildError(
      `The extraction rules of this atlas count the polygons of the ${RULES_RESOLUTION} topology: give its features in ruleFeatures to build at ${source.resolution}`,
      { unsupportedResolution: source.resolution },
    )
  }
  const attaches = source.resolution !== RULES_RESOLUTION && source.ruleFeatures !== undefined

  const { countries } = gatherById(source.features)
  const ruleCountries = attaches ? gatherById(source.ruleFeatures!).countries : countries
  const pad = (id: string) => id.padStart(3, '0')
  const boundsOf = (code: string) => territories.find(territory => territory.code === code)!.bounds

  const result = new Map<string, TerritoryFeature>()
  const outOfRangeIndices: Array<{ code: string, index: number }> = []
  const leftOutPolygons: LeftOutPolygon[] = []

  // A country that the atlas has no territory for gives the polygons that the rules extract from it, and no other
  const parentById = new Map<string, TerritoryInput | undefined>(territories.map(territory => [pad(territory.id), territory]))
  for (const { extraction } of territories) {
    if (extraction?.extractFrom && !parentById.has(pad(extraction.extractFrom))) {
      parentById.set(pad(extraction.extractFrom), undefined)
    }
  }

  for (const [id, parent] of parentById) {
    const feature = countries.get(id)
    if (!feature?.geometry) {
      continue
    }
    const ruleGeometry = ruleCountries.get(id)?.geometry
    const rules = territories.filter(({ extraction }) => extraction?.extractFrom && pad(extraction.extractFrom) === id)
    const appliesRules = rules.length > 0 && (!parent || ruleGeometry?.type === 'MultiPolygon')
    if (parent && (!ruleGeometry || (!attaches && !appliesRules))) {
      result.set(parent.code, territoryFeature(parent, feature.geometry, locale))
      continue
    }

    const byRules = appliesRules
      ? assignByRules(parent?.code, rules, polygonsOf(ruleGeometry ?? null), outOfRangeIndices)
      : polygonsOf(ruleGeometry ?? null).map(polygon => ({ polygon, code: parent?.code }))
    // d3-geo reads a flat ring as the whole sphere, which would contain every centroid
    const assigned = attaches
      ? attachToRules(parent?.code, polygonsOf(feature.geometry).filter(hasArea), byRules.filter(({ polygon }) => hasArea(polygon)), appliesRules ? withoutPolygonIndices(rules) : [], boundsOf, leftOutPolygons)
      : byRules
    const polygonsOfCode = (code: string) => assigned.filter(candidate => candidate.code === code).map(({ polygon }) => polygon)

    if (parent) {
      result.set(parent.code, territoryFeature(parent, { type: 'MultiPolygon', coordinates: polygonsOfCode(parent.code) }, locale))
    }
    for (const rule of rules) {
      const rulePolygons = polygonsOfCode(rule.code)
      if (rulePolygons.length > 0) {
        result.set(rule.code, territoryFeature(rule, { type: 'MultiPolygon', coordinates: rulePolygons }, locale))
      }
    }
  }

  // The coasts can serve several atlases: those of another atlas stay unread
  const coastlines = polygonsByCode(source.coastlines ?? [])
  for (const territory of territories) {
    const coordinates = coastlines.get(territory.code) ?? []
    if (coordinates.some(hasArea)) {
      result.set(territory.code, territoryFeature(territory, { type: 'MultiPolygon', coordinates }, locale))
    }
  }

  applyCuts(territories, source.resolution, result, locale)

  const missingDuplicateSources: string[] = []
  for (const territory of territories) {
    const sourceId = territory.extraction?.duplicateFrom
    if (!sourceId) {
      continue
    }
    const duplicated = [...result.values()].find(candidate => candidate.id === sourceId || candidate.properties.code === sourceId)
    if (duplicated) {
      result.set(territory.code, territoryFeature(territory, duplicated.geometry, locale))
    }
    // The copy of a known territory without polygon has none either
    else if (!territories.some(({ id, code }) => id === sourceId || code === sourceId)) {
      missingDuplicateSources.push(territory.code)
    }
  }

  if (outOfRangeIndices.length > 0 || missingDuplicateSources.length > 0) {
    throw new TerritoryBuildError('The extraction rules of this atlas do not match the topology', {
      ...(outOfRangeIndices.length > 0 && { outOfRangeIndices }),
      ...(missingDuplicateSources.length > 0 && { missingDuplicateSources }),
    })
  }

  return {
    features: [...result.values()].map(territory => ({ ...territory, geometry: rewindToD3(withoutFlatPolygons(territory.geometry)) })),
    leftOutPolygons,
  }
}

function buildFromCodes(territories: ReadonlyArray<TerritoryInput>, source: ByCodeSource, locale: string): TerritoryFeature[] {
  const byCode = new Map(territories.map(territory => [territory.code, territory]))
  const features = toSourceFeatures(source.features)
  const unknownCodes = new Set<string>()
  const antimeridianRings = new Set<string>()

  for (const feature of features) {
    const code = codeOf(feature)
    if (!byCode.has(code)) {
      unknownCodes.add(code)
    }
    else if (polygonsOf(feature.geometry).some(polygon => polygon.some(crossesAntimeridian))) {
      antimeridianRings.add(code)
    }
  }

  if (unknownCodes.size > 0 || antimeridianRings.size > 0) {
    throw new TerritoryBuildError('The features do not match the territories of this atlas', {
      ...(unknownCodes.size > 0 && { unknownCodes: [...unknownCodes] }),
      ...(antimeridianRings.size > 0 && { antimeridianRings: [...antimeridianRings] }),
    })
  }

  const polygons = polygonsByCode(features)
  return territories.flatMap((territory) => {
    const territoryPolygons = polygons.get(territory.code)
    return territoryPolygons
      ? [territoryFeature(territory, rewindToD3({ type: 'MultiPolygon', coordinates: territoryPolygons }), locale)]
      : []
  })
}

/**
 * Builds one feature per territory of an atlas. A Natural Earth source goes through the extraction rules of the
 * atlas, in the order of its territories; features by code are gathered by code.
 */
export function buildTerritories(
  config: AtlasTerritoriesInput,
  source: TerritorySource,
  { locale = 'en' }: { locale?: string } = {},
): BuiltTerritories {
  if (typeof config.territories === 'string') {
    if (config.territories !== '*') {
      throw new Error(`The territories of an atlas are a list or "*", not "${config.territories}"`)
    }
    if (source.kind === 'by-code') {
      throw new TerritoryBuildError('An atlas of every country reads a Natural Earth source', { byCodeOnWildcard: true })
    }
    return buildWorld(source)
  }

  const territories = config.territories
  const { features, leftOutPolygons } = source.kind === 'natural-earth'
    ? buildFromNaturalEarth(territories, source, locale)
    : { features: buildFromCodes(territories, source, locale), leftOutPolygons: [] }

  const built = new Set(features.map(feature => feature.properties.code))
  const mayBeEmpty = new Set(source.kind === 'natural-earth' ? territoriesMaybeEmpty(territories, source.resolution).map(({ code }) => code) : [])
  const emptyTerritories = territories.map(territory => territory.code).filter(code => !built.has(code) && mayBeEmpty.has(code))
  const missingCodes = territories.map(territory => territory.code).filter(code => !built.has(code) && !mayBeEmpty.has(code))
  if (missingCodes.length > 0) {
    throw new TerritoryBuildError(`No feature for ${missingCodes.join(', ')}`, { missingCodes })
  }

  return { collection: { type: 'FeatureCollection', features }, skippedFeatures: [], leftOutPolygons, emptyTerritories }
}
