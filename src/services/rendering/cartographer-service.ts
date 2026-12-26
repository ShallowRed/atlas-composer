import type { GeoProjection } from 'd3-geo'
import type { BoxedGeometry, ProjectionFrame } from '@/core/frames'
import type { GeoDataError } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import type { EntryDrawing, EntryNeighbors, EntryPaths, TerritoryBorders, TerritoryTitle } from '@/services/rendering/d3-map-renderer'
import type { GeoDataConfig } from '@/types'
import type { ProjectionParameterProvider } from '@/types/projection-parameters'
import type { ActiveTerritoryProvider, EntryProvider } from '@/types/territory'
import { boxedGeometry, frameBox, geometryInFrame } from '@/core/frames'
import { islandsOfNeighbors, minWeightAt, withoutIslands } from '@/core/geometry'
import { coversWorld, insetsShowing, isZoneCode, zoneBox } from '@/core/zones'
import { GeoDataService } from '@/services/data/geo-data-service'
import { CompositeProjection } from '@/services/projection/composite-projection'
import { D3MapRenderer } from '@/services/rendering/d3-map-renderer'
import { createTerritoryCode } from '@/types/branded'
import { isConicProjection } from '@/types/d3-geo-extended'

// The projections whose scales simplify a territory, the largest scale keeping the most points
type TerritoryProjections = (feature: GeoJSON.Feature) => GeoProjection[]

// What the paths of an entry depend on: its projection and the parameters applied to it, the simplified topology and the codes of the layer
export interface EntryPathsKey {
  projectionId: string | undefined
  parameters: string
  topology: object
  codes: string
}

export function samePathsKey(a: EntryPathsKey, b: EntryPathsKey): boolean {
  return a.projectionId === b.projectionId && a.parameters === b.parameters && a.topology === b.topology && a.codes === b.codes
}

// What the paths of the neighbor countries of an entry depend on: its projection and the parameters applied to it, and the geometries of the neighbors
interface NeighborPathsKey {
  projectionId: string | undefined
  parameters: string
  neighbors: readonly BoxedGeometry[]
}

function sameNeighborPathsKey(a: NeighborPathsKey, b: NeighborPathsKey): boolean {
  return a.projectionId === b.projectionId && a.parameters === b.parameters && a.neighbors === b.neighbors
}

// The parameters that d3 applies, each absent value written as null
export function appliedParameters(projection: GeoProjection): string {
  const parallels = isConicProjection(projection) ? projection.parallels() : null
  return JSON.stringify([
    projection.center(),
    projection.rotate(),
    parallels,
    projection.scale(),
    projection.translate(),
    projection.clipExtent() ?? null,
    projection.clipAngle() ?? null,
    projection.precision(),
  ])
}

// Entries that share a frame, and a territory that copies another one for a second inset, give the same path several times, whose transparent
// fills would add up. Each territory keeps its path in its own entry, which the selection reads, and any other path is drawn once. The same
// borders go to the last entry that still draws a territory, over the fills
function withoutRepeatedPaths(drawings: readonly EntryDrawing[], codes: readonly (string | undefined)[]): EntryDrawing[] {
  const drawn = new Set(drawings.flatMap(({ code, paths }) => paths.territories.filter((_, index) => codes[index] === code)))
  const drawOnce = (d: string) => {
    const isRepeated = drawn.has(d)
    drawn.add(d)
    return isRepeated ? '' : d
  }
  const filled = drawings.map(({ code, paths }) => ({
    code,
    paths: { ...paths, territories: paths.territories.map((d, index) => codes[index] === code ? d : drawOnce(d)) },
  }))
  const withTerritory = filled.filter(({ paths }) => paths.territories.some(Boolean))
  const lastEntryOf = (layer: 'borders' | 'claimedBorders') => new Map(withTerritory.map(({ code, paths }) => [paths[layer], code]))
  const bordersEntry = lastEntryOf('borders')
  const claimedEntry = lastEntryOf('claimedBorders')
  return filled.map(({ code, paths }) => ({
    code,
    paths: {
      ...paths,
      borders: bordersEntry.get(paths.borders) === code ? paths.borders : '',
      claimedBorders: claimedEntry.get(paths.claimedBorders) === code ? paths.claimedBorders : '',
    },
  }))
}

// The map drawn, and the frames of its projections for the basemap, taken at the same render
export interface RenderedMap {
  svg: SVGSVGElement
  frames: ProjectionFrame[]
}

export interface CompositeRenderOptions {
  width: number
  height: number
  titleOf?: TerritoryTitle
  fillTerritories?: boolean
}

// The providers that the custom composite reads at each build
export interface CustomCompositeSetup {
  entryProvider: EntryProvider
  parameterProvider: ProjectionParameterProvider
  activeTerritoryProvider: ActiveTerritoryProvider
  referenceScale?: number
  // The free world draws its countries as neighbors around the zones, an atlas as territories
  isFreeWorld?: boolean
}

export class Cartographer {
  private geoDataService: GeoDataService
  public customComposite: CompositeProjection | null = null

  private _lastProjection: GeoProjection | null = null
  private parameterProvider: ProjectionParameterProvider | null = null
  private entryProvider: EntryProvider | null = null
  private isFreeWorld: boolean
  // The paths of each entry of the custom composite at its last render, with the key that gave them
  private entryPaths = new Map<string, { key: EntryPathsKey, paths: EntryPaths }>()
  // The countries of the world around the territories of the atlas
  private neighborFeatures: readonly GeoJSON.Feature[] = []
  // The geometry of each neighbor country with its boxes, in the order of the neighbors
  private neighborGeometries: readonly BoxedGeometry[] = []
  // The same geometries without the islands that the last render drew as territories, and the codes of these islands
  private geometriesAroundIslands: { geometries: readonly BoxedGeometry[], codes: string } | null = null
  // The paths of the neighbor countries of each entry at its last render, with the key that gave them
  private neighborPaths = new Map<string, { key: NeighborPathsKey, paths: string[] }>()

  constructor(
    geoDataConfig: GeoDataConfig,
    { entryProvider, parameterProvider, activeTerritoryProvider, referenceScale, isFreeWorld = false }: CustomCompositeSetup,
  ) {
    this.geoDataService = new GeoDataService(geoDataConfig)
    this.customComposite = new CompositeProjection(entryProvider, parameterProvider, activeTerritoryProvider, referenceScale)
    this.parameterProvider = parameterProvider
    this.entryProvider = entryProvider
    this.isFreeWorld = isFreeWorld
  }

  get lastProjection(): GeoProjection | null {
    return this._lastProjection
  }

  get geoData(): GeoDataService {
    return this.geoDataService
  }

  get neighbors(): readonly GeoJSON.Feature[] {
    return this.neighborFeatures
  }

  setNeighbors(features: readonly GeoJSON.Feature[]): void {
    this.neighborFeatures = features
    // Frozen, the array stays out of the reactive proxy of the store that holds the cartographer, which would wrap each coordinate read at each render
    this.neighborGeometries = Object.freeze(features.map(feature => boxedGeometry(feature.geometry)))
    this.geometriesAroundIslands = null
  }

  private neighborGeometriesAround(territories: readonly GeoJSON.Feature[]): readonly BoxedGeometry[] {
    const islands = islandsOfNeighbors(this.neighborFeatures, territories)
    if (islands.length === 0) {
      return this.neighborGeometries
    }
    const codes = JSON.stringify(islands.map(({ properties }) => properties?.code))
    if (this.geometriesAroundIslands?.codes !== codes) {
      const around = withoutIslands(this.neighborFeatures, islands)
      const geometries = this.neighborGeometries.map((boxed, index) => around[index] === this.neighborFeatures[index] ? boxed : boxedGeometry(around[index]!.geometry))
      this.geometriesAroundIslands = { geometries: Object.freeze(geometries), codes }
    }
    return this.geometriesAroundIslands.geometries
  }

  async init(): Promise<Result<void, GeoDataError>> {
    this.entryPaths.clear()
    this.neighborPaths.clear()
    return this.geoDataService.loadData()
  }

  updateReferenceScale(scale: number | undefined): void {
    if (this.customComposite && scale !== undefined) {
      this.customComposite.updateReferenceScale(scale)
    }
  }

  // As in the GeoJSON export, a zone shows the territories of the atlas that have no entry, checked or unchecked
  private codesInZones(zones: readonly { territoryCode: string }[]): string[] {
    if (this.isFreeWorld || zones.length === 0) {
      return []
    }
    const entryCodes = new Set<string>(this.entryProvider?.getEntries().map(({ code }) => code))
    return this.geoDataService.territoryCodes().filter(code => !entryCodes.has(code))
  }

  // Each territory simplified to the scale of the projections that draw it, at its centroid, and the meshes of their borders
  // The source is the simplified topology, or the collection drawn as given
  private simplify(data: GeoJSON.FeatureCollection, projectionsOf: TerritoryProjections): { territories: GeoJSON.FeatureCollection, mesh?: TerritoryBorders, source: object } {
    const minWeights = new Map<string, number>()
    for (const feature of data.features) {
      const code = feature.properties?.code
      const projections = projectionsOf(feature)
      const centroid = code === undefined ? undefined : this.geoDataService.centroid(code)
      if (projections.length > 0 && centroid) {
        minWeights.set(code, Math.min(...projections.map(projection => minWeightAt(projection, centroid))))
      }
    }
    // A collection without a territory of the loaded topology is drawn as given
    if (minWeights.size === 0) {
      return { territories: data, source: data }
    }
    const simplified = this.geoDataService.simplified(minWeights)
    return {
      territories: {
        type: 'FeatureCollection',
        features: data.features.map(feature => simplified.feature(feature.properties?.code) ?? feature),
      },
      mesh: simplified.mesh,
      source: simplified,
    }
  }

  async render(options: CompositeRenderOptions): Promise<RenderedMap> {
    const { width, height, titleOf, fillTerritories } = options

    if (!this.customComposite) {
      throw new Error('Custom composite projection not configured for this region')
    }

    const customComposite = this.customComposite
    const projectionFn = customComposite.build(width, height)

    this._lastProjection = projectionFn

    if (!projectionFn) {
      return { svg: D3MapRenderer.createSvgElement(width, height), frames: [] }
    }

    const subProjections = customComposite.getAllSubProjectionData()
    const zones = subProjections.filter(({ territoryCode }) => isZoneCode(territoryCode))
    const rawData = this.geoDataService.getTerritoriesData([...subProjections.map(({ territoryCode }) => territoryCode), ...this.codesInZones(zones)])

    // One frame per active territory, in the order of the drawing; the frame of an entry whose box covers the world shows the whole world
    const entries = this.entryProvider?.getEntries() ?? []
    const frames = subProjections.map(({ territoryCode, projection }) => {
      const entry = entries.find(({ code }) => code === territoryCode)
      return {
        code: territoryCode,
        projection,
        extent: (projection.clipExtent?.() ?? [[0, 0], [width, height]]) as ProjectionFrame['extent'],
        ...(entry && coversWorld(zoneBox(entry)) ? { isWorld: true } : {}),
      }
    })

    // Each territory keeps the simplification at the scale of its own entry and of the insets that show it, or of the zones without entry, in the frames of the other entries too
    const placed = subProjections.map(({ territoryCode, bounds, projection }) => ({ code: territoryCode, bounds, projection }))
    const { territories, mesh, source } = this.simplify(rawData, (feature) => {
      const own = customComposite.getSubProjectionData(feature.properties?.code)
      return (own ? [own, ...insetsShowing(own.bounds, placed)] : zones).map(({ projection }) => projection)
    })
    const territoryCodes = territories.features.map(feature => feature.properties?.code as string | undefined)
    const codes = JSON.stringify(territoryCodes)
    const neighbors = this.neighborGeometriesAround(rawData.features)
    const drawings: EntryDrawing[] = []
    const entryNeighbors: EntryNeighbors[] = []
    const drawnNeighbors = new Set<string>()
    for (const { code, projection } of frames) {
      const projectionId = this.parameterProvider?.getEffectiveParameters(createTerritoryCode(code)).projectionId
      const parameters = appliedParameters(projection)
      drawings.push({ code, paths: this.pathsOfEntry(code, projection, territories, mesh, { projectionId, parameters, topology: source, codes }) })
      // An entry without clipExtent would cover the other frames with its neighbors
      if (neighbors.length > 0 && projection.clipExtent()) {
        const paths = this.neighborPathsOfEntry(code, projection, { projectionId, parameters, neighbors }).filter(d => !drawnNeighbors.has(d))
        paths.forEach(d => drawnNeighbors.add(d))
        entryNeighbors.push({ code, paths })
      }
    }
    // An entry that leaves the composition leaves the memory of the paths
    for (const memory of [this.entryPaths, this.neighborPaths]) {
      for (const code of memory.keys()) {
        if (!frames.some(frame => frame.code === code)) {
          memory.delete(code)
        }
      }
    }
    const svg = D3MapRenderer.createSvgElement(width, height)
    if (neighbors.length > 0) {
      D3MapRenderer.renderNeighbors(svg, entryNeighbors)
    }
    D3MapRenderer.renderEntries(svg, territories, withoutRepeatedPaths(drawings, territoryCodes), { enableTooltips: true, titleOf, fillTerritories })

    return { svg, frames }
  }

  // The paths of the last render of an entry when their key is the same, computed otherwise
  private pathsOfEntry(code: string, projection: GeoProjection, territories: GeoJSON.FeatureCollection, mesh: TerritoryBorders | undefined, key: EntryPathsKey): EntryPaths {
    const kept = this.entryPaths.get(code)
    if (kept && samePathsKey(kept.key, key)) {
      return kept.paths
    }
    const paths = D3MapRenderer.entryPaths(territories, projection, mesh)
    this.entryPaths.set(code, { key, paths })
    return paths
  }

  // The paths of the neighbor countries of the last render of an entry when their key is the same, computed otherwise
  private neighborPathsOfEntry(code: string, projection: GeoProjection, key: NeighborPathsKey): string[] {
    const kept = this.neighborPaths.get(code)
    if (kept && sameNeighborPathsKey(kept.key, key)) {
      return kept.paths
    }
    const frame = frameBox(projection)
    const paths = D3MapRenderer.neighborPaths(key.neighbors.map(boxed => geometryInFrame(boxed, frame)), projection)
    this.neighborPaths.set(code, { key, paths })
    return paths
  }
}
