import type { GeometryCollection, GeometryObject, Objects, Topology } from 'topojson-specification'
import type { GeoDataError } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import type { GeoDataConfig } from '@/types'
import * as d3 from 'd3-geo'
import * as topojson from 'topojson-client'
import { presimplify, sphericalTriangleArea } from 'topojson-simplify'
import { simplifyTopology, withoutAntimeridianSeams } from '@/core/geometry'
import { err, ok } from '@/core/types/result'
import { JsonFileLoader } from '@/services/data/json-file-loader'
import { logger } from '@/utils/logger'

const debug = logger.data.loader

interface TerritoryRecord {
  id: string
  iso: string
  name: string
  code: string
  area: number
  geometry?: any
  bounds?: [number, number, number, number]
  center?: [number, number]
}

const TERRITORIES_OBJECT = 'territories'

/** The territories of a file of src/public/data/: a topology whose object `territories`, or another one by its name, holds one geometry per territory, with its code */
export function territoryFeatures(topology: unknown, path: string, objectName = TERRITORIES_OBJECT): Result<GeoJSON.Feature[], GeoDataError> {
  const candidate = topology as Partial<Topology> | null
  if (candidate?.type !== 'Topology' || !Array.isArray(candidate.arcs) || !candidate.objects) {
    return err({ code: 'GEODATA_INVALID_STRUCTURE', path })
  }
  const territories = candidate.objects[objectName]
  if (territories?.type !== 'GeometryCollection') {
    return err({ code: 'GEODATA_MISSING_OBJECT', objectName })
  }
  return ok(topojson.feature(candidate as Topology, territories).features)
}

export interface TerritoryGeoData {
  territory: TerritoryRecord
  feature: GeoJSON.Feature
  bounds: [number, number, number, number]
  // geoCentroid of the feature, which the mean of the longitudes of the bounds misses across the antimeridian
  centroid: [number, number]
}

/** The territories simplified to their weights, and the mesh of the borders of a group of territories */
export interface SimplifiedTerritories {
  feature: (code: string) => GeoJSON.Feature | undefined
  mesh: (codes: readonly string[]) => GeoJSON.MultiLineString
}

function codeOf(geometry: GeometryObject): string | undefined {
  return (geometry.properties as { code?: string } | undefined)?.code
}

function sameWeights(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): boolean {
  if (a.size !== b.size) {
    return false
  }
  for (const [code, weight] of a) {
    const other = b.get(code)
    // A drag translates the projections, and the weights that minWeightAt measures then differ in their last digits only
    if (other === undefined || Math.abs(other - weight) > 1e-6 * Math.max(other, weight)) {
      return false
    }
  }
  return true
}

export class GeoDataService {
  private territoryData: Map<string, TerritoryGeoData> = new Map()
  private topologyData: unknown = null
  private presimplified: Topology<Objects> | null = null
  private lastSimplified: { minWeights: ReadonlyMap<string, number>, territories: SimplifiedTerritories } | null = null
  private isLoaded = false
  public readonly config: GeoDataConfig

  constructor(config: GeoDataConfig) {
    this.config = config
  }

  async loadData(): Promise<Result<void, GeoDataError>> {
    if (this.isLoaded) {
      return ok(undefined)
    }

    try {
      const topology = await JsonFileLoader.loadUrl(this.config.dataPath)
      if (!topology.ok) {
        return topology
      }
      this.topologyData = topology.value

      const metadata = await JsonFileLoader.loadUrl(this.config.metadataPath)
      if (!metadata.ok) {
        return metadata
      }

      const processResult = await this.processTerritoriesData()
      if (!processResult.ok) {
        return processResult
      }

      this.isLoaded = true
      return ok(undefined)
    }
    catch (error) {
      debug('Data processing error: %O', error)
      return err({ code: 'GEODATA_INVALID_STRUCTURE', path: this.config.dataPath })
    }
  }

  private async processTerritoriesData(): Promise<Result<void, GeoDataError>> {
    const features = territoryFeatures(this.topologyData, this.config.dataPath)
    if (!features.ok) {
      return features
    }

    for (const feature of features.value) {
      const code = feature.properties?.code
      if (!code) {
        continue
      }

      const territory: TerritoryRecord = {
        id: String(feature.id ?? feature.properties?.id),
        iso: feature.properties?.iso || '', // Empty for the world
        name: feature.properties?.name,
        code,
        area: this.calculateArea(feature),
      }

      const bounds = this.calculateBounds(feature)
      const center = this.calculateCenter(bounds)

      this.territoryData.set(code, {
        territory: { ...territory, bounds, center },
        feature,
        bounds,
        centroid: d3.geoCentroid(feature),
      })
    }

    this.presimplified = presimplify(this.topologyData as Topology<Objects>, sphericalTriangleArea)
    return ok(undefined)
  }

  private calculateArea(feature: GeoJSON.Feature): number {
    const areaInSteradians = d3.geoArea(feature)
    const earthRadiusKm = 6371 // Earth's radius in kilometers
    const areaInKm2 = areaInSteradians * earthRadiusKm * earthRadiusKm
    return Math.round(areaInKm2)
  }

  private calculateBounds(feature: GeoJSON.Feature): [number, number, number, number] {
    const bounds = d3.geoBounds(feature)
    return [bounds[0][0], bounds[0][1], bounds[1][0], bounds[1][1]]
  }

  private calculateCenter(bounds: [number, number, number, number]): [number, number] {
    const [minX, minY, maxX, maxY] = bounds
    return [(minX + maxX) / 2, (minY + maxY) / 2]
  }

  private ensureLoaded(): void {
    if (!this.isLoaded) {
      throw new Error('GeoDataService read before a successful loadData')
    }
  }

  territoryCodes(): string[] {
    this.ensureLoaded()
    return [...this.territoryData.keys()]
  }

  centroid(code: string): [number, number] | undefined {
    return this.territoryData.get(code)?.centroid
  }

  /**
   * The territories of the codes of minWeights, each simplified to its weight, and their meshes. A border shared by two
   * territories keeps the points of the smaller weight. The last result serves again for the same weights.
   */
  simplified(minWeights: ReadonlyMap<string, number>): SimplifiedTerritories {
    this.ensureLoaded()
    if (this.lastSimplified && sameWeights(this.lastSimplified.minWeights, minWeights)) {
      return this.lastSimplified.territories
    }

    const topology = simplifyTopology(this.presimplified!, TERRITORIES_OBJECT, geometry => minWeights.get(codeOf(geometry) ?? ''))
    const geometries = new Map((topology.objects[TERRITORIES_OBJECT] as GeometryCollection).geometries.map(geometry => [codeOf(geometry), geometry]))
    const features = new Map<string, GeoJSON.Feature>()

    const territories: SimplifiedTerritories = {
      feature: (code) => {
        const geometry = minWeights.has(code) ? geometries.get(code) : undefined
        if (geometry && !features.has(code)) {
          features.set(code, topojson.feature(topology, geometry) as GeoJSON.Feature)
        }
        return features.get(code)
      },
      mesh: codes => withoutAntimeridianSeams(topojson.mesh(topology, {
        type: 'GeometryCollection',
        geometries: codes.flatMap(code => geometries.get(code) ?? []),
      })),
    }
    this.lastSimplified = { minWeights, territories }
    return territories
  }

  async getCompleteData(): Promise<GeoJSON.FeatureCollection> {
    this.ensureLoaded()

    const allFeatures: GeoJSON.Feature[] = []

    for (const [_, territoryData] of this.territoryData) {
      allFeatures.push(territoryData.feature)
    }

    return {
      type: 'FeatureCollection',
      features: allFeatures,
    }
  }

  // The features of the territories of the codes, in their order; a code without territory gives no feature
  getTerritoriesData(territoryCodes: readonly string[]): GeoJSON.FeatureCollection {
    this.ensureLoaded()

    const allFeatures: GeoJSON.Feature[] = []
    for (const code of territoryCodes) {
      const territory = this.territoryData.get(code)
      if (territory) {
        allFeatures.push(territory.feature)
      }
    }
    return { type: 'FeatureCollection', features: allFeatures }
  }

  async getAllTerritories(): Promise<TerritoryGeoData[]> {
    this.ensureLoaded()
    return Array.from(this.territoryData.values())
  }
}
