import type { CanvasDimensions, CompositeProjectionConfig } from '@atlas-composer/specification'
import type { GeoProjection } from 'd3-geo'
import type { AtlasId, PresetId, TerritoryCode } from '@/types/branded'
import type { Territory } from '@/types/territory'
import { ProjectionLoader } from '@atlas-composer/projection-loader'
import { d3ProjectionFactories } from '@atlas-composer/projection-loader/helpers'
import { DEFAULT_REFERENCE_SCALE } from '@atlas-composer/specification'
import { createPinia, setActivePinia } from 'pinia'
import { vi } from 'vitest'
import { loadAtlasFromConfigs, readAtlasContours } from '@/__tests__/test-utils'
import { resolveI18nValue } from '@/core/atlases/i18n-utils'
import { DEFAULT_ATLAS, getAtlasConfig } from '@/core/atlases/registry'
import { FREE_WORLD_ATLAS_ID, isFreeWorld } from '@/core/atlases/utils'
import { DEFAULT_CANVAS_DIMENSIONS } from '@/core/projections/defaults'
import { ok } from '@/core/types/result'
import { packComposition, parseSharedLink } from '@/core/view'
import { CompositeExportService } from '@/services/export/composite-export-service'
import { CompositeImportService } from '@/services/export/composite-import-service'
import { CompositeProjection } from '@/services/projection/composite-projection'
import { Cartographer } from '@/services/rendering/cartographer-service'
import { writeSavedComposition } from '@/services/storage/saved-composition'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useParameterStore } from '@/stores/parameters'
import { useProjectionStore } from '@/stores/projection'
import { useViewStore } from '@/stores/view'

// The key of the browser storage that holds the saved composition
export const SAVED_COMPOSITION_KEY = 'atlas-composer:saved-composition'

export type Point = [number, number]

export type ClipExtent = [[number, number], [number, number]] | null

// A composite and the clip extent of each of its sub-projections, by code
export interface BuiltComposite {
  project: (point: Point) => Point | null
  invert: (point: Point) => Point | null
  clipExtents: Map<string, ClipExtent>
}

interface ApplicationComposite {
  project: (territoryCode: string, point: Point) => Point | null
  subProjection: (territoryCode: string) => GeoProjection
  composite: (dimensions: CanvasDimensions) => BuiltComposite
  exportToJSON: () => CompositeProjectionConfig
}

export async function startApplication(atlasId: AtlasId) {
  setActivePinia(createPinia())
  await loadAtlasFromConfigs(atlasId)
  const atlasStore = useAtlasStore()
  atlasStore.selectedAtlasId = atlasId
  // The geographic data of src/public/data is not versioned
  const geoDataStore = useGeoDataStore()
  vi.spyOn(geoDataStore, 'loadAllAtlasData').mockImplementation(async () => {
    geoDataStore.territoriesData = atlasStore.territories as unknown as Territory[]
    return ok(undefined)
  })
  vi.spyOn(geoDataStore, 'reinitialize').mockResolvedValue(ok(undefined))
}

// A real cartographer of the custom composite on the configuration of the current atlas, without geographic data
function attachCartographer() {
  const geoDataStore = useGeoDataStore()
  const atlasConfig = useAtlasStore().currentAtlasConfig!
  geoDataStore.cartographer = new Cartographer(atlasConfig.geoDataConfig, {
    entryProvider: useCompositionEntriesStore().entryProvider,
    parameterProvider: useParameterStore().parameterProvider,
    activeTerritoryProvider: useViewStore().activeTerritoryProvider,
    referenceScale: useProjectionStore().referenceScale,
    isFreeWorld: isFreeWorld(atlasConfig.id),
  })
  return geoDataStore
}

// The application before the opening of the editor, whose openings attach a real cartographer, so that the composition file is available at their end
export async function startEditor(atlasId: AtlasId = DEFAULT_ATLAS) {
  await startApplication(atlasId)
  vi.mocked(useGeoDataStore().reinitialize).mockImplementation(async () => {
    attachCartographer()
    return ok(undefined)
  })
}

export async function openAtlasWithCartographer(atlasId: AtlasId) {
  await startApplication(atlasId)
  await useCompositionStore().initializeAtlas()
  return attachCartographer()
}

// The free world, empty, with a real cartographer of its custom composite, without geographic data
export async function openFreeWorldWithCartographer() {
  await startApplication(FREE_WORLD_ATLAS_ID)
  await useCompositionStore().openFreeWorld()
  return attachCartographer()
}

// The territories of an atlas with their contours, which the application reads from src/public/data
export function territoriesWithContours(atlasId: AtlasId): Territory[] {
  return readAtlasContours(atlasId).features.map(feature => ({
    code: feature.properties.code as TerritoryCode,
    name: feature.properties.code,
    area: 0,
    region: '',
    data: { type: 'FeatureCollection', features: [feature] },
  }) satisfies Territory)
}

// An atlas with the contours of its territories
export async function openCompositeWithContours(atlasId: AtlasId) {
  await startApplication(atlasId)
  await useCompositionStore().initializeAtlas()
  useGeoDataStore().territoriesData = territoriesWithContours(atlasId)
}

export function buildApplicationComposite(atlasId: AtlasId): ApplicationComposite {
  const projectionStore = useProjectionStore()
  const { parameterProvider } = useParameterStore()
  const atlasConfig = getAtlasConfig(atlasId)
  const composite = new CompositeProjection(
    useCompositionEntriesStore().entryProvider,
    parameterProvider,
    useViewStore().activeTerritoryProvider,
    projectionStore.referenceScale,
  )

  const buildSubProjection = (territoryCode: string) => {
    const { width, height } = projectionStore.canvasDimensions!
    composite.build(width, height)
    return composite.getSubProjectionData(territoryCode)?.projection
  }

  return {
    project: (territoryCode, point) => buildSubProjection(territoryCode)?.(point) ?? null,
    subProjection: territoryCode => buildSubProjection(territoryCode)!,
    composite: ({ width, height }) => {
      const projection = composite.build(width, height)!
      return {
        project: point => projection(point) as Point | null,
        invert: point => projection.invert?.(point) as Point | null ?? null,
        clipExtents: new Map(composite.getAllSubProjectionData().map(({ territoryCode, projection: sub }) => [territoryCode, sub.clipExtent() as ClipExtent])),
      }
    },
    exportToJSON: () => CompositeExportService.exportToJSON(
      composite,
      atlasId,
      resolveI18nValue(atlasConfig.name, 'en'),
      parameterProvider,
      projectionStore.referenceScale ?? DEFAULT_REFERENCE_SCALE,
      projectionStore.canvasDimensions ?? DEFAULT_CANVAS_DIMENSIONS,
    ),
  }
}

// Path of the import modal: the file is read by CompositeImportService, then applied
export async function importIntoApplication(json: string, canvasDimensions?: CanvasDimensions): Promise<ApplicationComposite> {
  const atlasId = JSON.parse(json).metadata.atlasId as AtlasId
  await startApplication(atlasId)
  const projectionStore = useProjectionStore()
  if (canvasDimensions) {
    projectionStore.canvasDimensions = canvasDimensions
  }

  const read = CompositeImportService.importFromJSON(json, {
    atlasConfig: getAtlasConfig(atlasId),
    canvasDimensions: projectionStore.canvasDimensions ?? DEFAULT_CANVAS_DIMENSIONS,
  })
  if (!read.ok) {
    throw new Error(JSON.stringify(read.error))
  }

  const result = await useCompositionStore().importConfiguration(read.value)
  if (!result.ok) {
    throw new Error(JSON.stringify(result.error))
  }

  return buildApplicationComposite(atlasId)
}

// A file saved in the browser storage, then resumed by the opening of the editor on another atlas
export async function resumeIntoApplication(config: CompositeProjectionConfig) {
  const written = writeSavedComposition(JSON.stringify(config))
  if (!written.ok) {
    throw new Error(written.error.code)
  }
  await startEditor()
  if (!await useCompositionStore().startMapView()) {
    throw new Error(JSON.stringify(useGeoDataStore().error))
  }
  return useGeoDataStore()
}

// The link of a composition file, opened in an editor that starts on another atlas; gives whether the opening ended without failure
export async function openLinkOf(config: CompositeProjectionConfig, { atlas = config.metadata.atlasId, change = (packed: string) => packed } = {}): Promise<boolean> {
  const packed = change(await packComposition(JSON.stringify(config)))
  await startEditor()
  return useCompositionStore().startMapView(parseSharedLink({ atlas }, `#composition=${packed}`))
}

export const savedText = () => localStorage.getItem(SAVED_COMPOSITION_KEY)

export const currentAtlas = () => useAtlasStore().selectedAtlasId

// Another scale for the first active territory
export function changeScale(scale: number): TerritoryCode {
  const code = [...useViewStore().activeTerritoryCodes][0]!
  useParameterStore().setTerritoryParameter(code, 'scaleMultiplier', scale)
  return code
}

// The counterpart of a full or refused storage: each writing throws
export function refuseWritings() {
  const getItem = localStorage.getItem.bind(localStorage)
  const fail = () => {
    throw new DOMException('full', 'QuotaExceededError')
  }
  vi.stubGlobal('localStorage', { getItem, setItem: fail, removeItem: fail })
}

export async function loadPresetIntoApplication(atlasId: AtlasId, presetId: PresetId): Promise<ApplicationComposite> {
  await startApplication(atlasId)

  const result = await useCompositionStore().loadPreset({ presetId })
  if (!result.ok) {
    throw new Error(JSON.stringify(result.error))
  }

  return buildApplicationComposite(atlasId)
}

function load(config: CompositeProjectionConfig, territories: CompositeProjectionConfig['territories'][number][], factories = d3ProjectionFactories) {
  const loader = new ProjectionLoader()
  loader.registerAll(factories)
  const { width, height } = config.canvasDimensions
  return loader.loadFromJSON(JSON.stringify({ ...config, territories }), { width, height })
}

export function loadWithLoader(config: CompositeProjectionConfig, territoryCode: string) {
  // Clipping hides the points outside the extent; the comparison bears on the projected coordinates, so the extent holds them all
  const territories = config.territories
    .filter(t => t.code === territoryCode)
    .map(({ layout: { translateOffset }, ...territory }) => ({
      ...territory,
      layout: { translateOffset, pixelClipExtent: [-1e6, -1e6, 1e6, 1e6] as [number, number, number, number] },
    }))
  return load(config, territories)
}

// The projection that the loader creates for a territory, read through a wrapped factory
export function loadSubProjection(config: CompositeProjectionConfig, territoryCode: string): GeoProjection {
  let created: unknown
  const factories = Object.fromEntries(Object.entries(d3ProjectionFactories).map(([id, factory]) => [id, () => {
    created = factory()
    return created as ReturnType<typeof factory>
  }]))
  load(config, config.territories.filter(t => t.code === territoryCode), factories)
  return created as GeoProjection
}

// The composite of the loader at the dimensions of the file; the loader gives no access to its sub-projections,
// so wrapped factories keep the projections of the last build, created in the order of the territories
export function loadCompositeWithLoader(config: CompositeProjectionConfig): BuiltComposite {
  const created: GeoProjection[] = []
  const factories = Object.fromEntries(Object.entries(d3ProjectionFactories).map(([id, factory]) => [id, () => {
    const projection = factory()
    created.push(projection as unknown as GeoProjection)
    return projection
  }]))
  const composite = load(config, config.territories, factories)
  const lastBuild = created.slice(-config.territories.length)
  return {
    project: point => composite(point) as Point | null,
    invert: point => composite.invert?.(point) as Point | null ?? null,
    clipExtents: new Map(config.territories.map(({ code }, i) => [code, lastBuild[i]!.clipExtent() as ClipExtent])),
  }
}

// Twenty-five points of a box, at the fractions -0.02, 0.02, 0.5, 0.98 and 1.02 of each axis, on both sides of each edge;
// latitudes are bounded to [-90, 90], longitudes wrapped into [-180, 180], across the antimeridian when minLon exceeds maxLon
export function gridAcrossBounds([[minLon, minLat], [maxLon, maxLat]]: [Point, Point]): Point[] {
  const fractions = [-0.02, 0.02, 0.5, 0.98, 1.02]
  const east = minLon > maxLon ? maxLon + 360 : maxLon
  const wrap = (longitude: number) => (longitude > 180 ? longitude - 360 : longitude < -180 ? longitude + 360 : longitude)
  return fractions.flatMap(fx => fractions.map((fy): Point => [
    wrap(minLon + (east - minLon) * fx),
    Math.max(-90, Math.min(90, minLat + (maxLat - minLat) * fy)),
  ]))
}

// Clockwise ring: d3-geo reads it as the box, not as the rest of the sphere
export function boundsPolygon([[minLon, minLat], [maxLon, maxLat]]: [Point, Point], properties: GeoJSON.GeoJsonProperties = {}): GeoJSON.Feature<GeoJSON.Polygon> {
  return {
    type: 'Feature',
    properties,
    geometry: {
      type: 'Polygon',
      coordinates: [[[minLon, minLat], [minLon, maxLat], [maxLon, maxLat], [maxLon, minLat], [minLon, minLat]]],
    },
  }
}

// Nine points of a box; across the antimeridian, when minLon exceeds maxLon, their longitudes are wrapped into [-180, 180]
export function pointsInBounds([[minLon, minLat], [maxLon, maxLat]]: [Point, Point]): Point[] {
  const fractions = [0.25, 0.5, 0.75]
  const east = minLon > maxLon ? maxLon + 360 : maxLon
  const wrap = (longitude: number) => (longitude > 180 ? longitude - 360 : longitude)
  return fractions.flatMap(fx => fractions.map((fy): Point => [
    wrap(minLon + (east - minLon) * fx),
    minLat + (maxLat - minLat) * fy,
  ]))
}

export function distance(a: Point | null, b: Point | null): number {
  if (!a || !b) {
    return Number.POSITIVE_INFINITY
  }
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}
