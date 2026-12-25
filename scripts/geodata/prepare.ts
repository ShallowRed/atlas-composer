import type { Topology } from 'topojson-specification'
import type { BackendConfig, BackendTerritory } from '#scripts/config/adapter'
import type { LoadedConfig } from '#scripts/config/loader'
import type { FeaturesInput, SourceFeature, TerritoryFeature } from '../../packages/preset-library/src/territories.js'
import type { CutLines } from './un-borders.js'
import { readFileSync } from 'node:fs'
import * as topojson from 'topojson-client'
import { topology as toTopologyOf } from 'topojson-server'
import { countriesOfUnMaps } from '#scripts/geodata/un-borders'
import { logger } from '#scripts/utils/logger'
import { buildTerritories, createNaturalEarthSource, RULES_RESOLUTION } from '../../packages/preset-library/src/territories.js'

interface Metadata {
  name: string
  description: string
  source: string
  sourceUrl: string
  resolution: string
  created: string
  territories: Record<string, BackendTerritory>
  count: number
}

export interface PreparedAtlasData {
  territories: { type: 'FeatureCollection', features: TerritoryFeature[] }
  /** The countries of the world as the maps of the United Nations attach them, for the atlas of the world at 50m */
  unMaps?: { type: 'FeatureCollection', features: TerritoryFeature[] }
  metadata: Metadata
}

function createMetadata(config: BackendConfig, resolution: string, dataSourceUrl: string, created: string, coastlines: SourceFeature[]): Metadata {
  const codes = new Set(Object.values(config.territories).map(({ code }) => code))
  const coastlineSources = coastlines.filter(({ properties }) => codes.has(String(properties?.code))).flatMap(({ properties }) => properties?.sources as string[])
  return {
    name: config.name,
    description: config.description,
    source: [...new Set(['Natural Earth', ...coastlineSources])].join(', '),
    sourceUrl: dataSourceUrl,
    resolution,
    created,
    territories: config.territories,
    count: Object.keys(config.territories).length,
  }
}

function naturalEarthUrl(resolution: string): string {
  return `https://cdn.jsdelivr.net/npm/world-atlas@2/countries-${resolution}.json`
}

function readCoastlines(): FeaturesInput {
  return JSON.parse(readFileSync('configs/coastlines.json', 'utf8'))
}

function readUnBorders(): CutLines {
  return JSON.parse(readFileSync('configs/un-borders.json', 'utf8'))
}

function countriesOf(topology: Topology) {
  const countries = topology.objects.countries
  if (!countries) {
    throw new Error('No countries object found in world data')
  }
  return topojson.feature(topology, countries)
}

/**
 * Builds the territories of an atlas from a Natural Earth topology. At another resolution than 50m, ruleTopology is
 * the 50m topology, whose polygons the extraction rules count.
 */
export function prepareAtlasData(
  { unified, backend: config }: LoadedConfig,
  topology: Topology,
  options: { resolution: string, created: string, ruleTopology?: Topology },
): PreparedAtlasData {
  const ruleFeatures = options.ruleTopology && countriesOf(options.ruleTopology)
  const source = createNaturalEarthSource(countriesOf(topology), options.resolution, ruleFeatures, readCoastlines())
  const { collection, skippedFeatures, leftOutPolygons } = buildTerritories(unified, source)
  if (skippedFeatures.length > 0) {
    logger.warning(`  Skipped ${skippedFeatures.length} features without geometry or name: ${skippedFeatures.join(', ')}`)
  }
  if (leftOutPolygons.length > 0) {
    const polygons = leftOutPolygons.map(({ code, centroid: [longitude, latitude] }) => `${code} (${longitude.toFixed(2)}, ${latitude.toFixed(2)})`)
    logger.warning(`  Left out ${leftOutPolygons.length} polygons that ${options.resolution} draws far from their territory: ${polygons.join(', ')}`)
  }
  logger.success(`  Total territories: ${collection.features.length}`)
  // The lines end on the vertices of the countries at 50m, the resolution that the site reads
  const hasUnMaps = unified.territories === '*' && options.resolution === RULES_RESOLUTION
  return {
    territories: collection,
    ...(hasUnMaps && { unMaps: { type: 'FeatureCollection', features: countriesOfUnMaps(collection.features, readUnBorders()) } }),
    metadata: createMetadata(config, options.resolution, naturalEarthUrl(options.resolution), options.created, source.coastlines ?? []),
  }
}

// Steps of the grid of coordinates across the extent of an atlas: 4 m at most, for an atlas that spans the globe
const GRID_STEPS = 1e7

/** The territories of an atlas as a topology, whose object `territories` holds one geometry per territory, and whose object `unMaps` holds the countries of the maps of the United Nations */
export function toTopology(territories: PreparedAtlasData['territories'], unMaps?: PreparedAtlasData['unMaps']): Topology {
  return toTopologyOf({ territories, ...(unMaps && { unMaps }) } as Record<string, GeoJSON.FeatureCollection>, GRID_STEPS)
}
