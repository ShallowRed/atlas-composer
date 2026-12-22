import type { CanvasDimensions } from '@atlas-composer/specification'
import type { BasemapSource, BasemapSourceDefinition, PlaceLabel, VectorPalette } from '@/core/basemap'
import type { Extent, ProjectionFrame } from '@/core/frames'
import type { CanvasRect } from '@/core/positioning'
import type { BasemapError } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import { inExtent } from '@atlas-composer/projection-core'
import { VectorTile } from '@mapbox/vector-tile'
import { geoPath } from 'd3-geo'
import { PbfReader } from 'pbf'
import { BASEMAP_CACHE_DIRECTORY, BASEMAP_SOURCE_DEFINITIONS, coverFrame, FLAT_LAND_COLOR, labelsToDraw, limitTiles, NORTH_CAP, sampleTiles, shadeTile, straightLines, tilePositions, tileUrl, WATER_COLOR, zoomForFrame } from '@/core/basemap'
import { clampExtent, hasNonEmptyExtent, pixelExtent, withClipExtent, withPrecision } from '@/core/frames'
import { err, ok } from '@/core/types/result'
import { JsonFileLoader } from '@/services/data/json-file-loader'
import { elevationTile } from '@/services/rendering/elevation-tiles'
import { TileCache } from '@/services/rendering/tile-cache'

export interface BasemapRenderOptions {
  width: number
  height: number
  pixelRatio: number
  // Pixel ratio from which the zoom of the tiles is computed: the first, coarser pass reads the tiles of the final one
  zoomPixelRatio?: number
  palette: VectorPalette
  // Language of the names of places, with the Latin name as fallback
  locale: string
  signal: AbortSignal
}

export interface BasemapImage {
  image: Blob
  missingTiles: number
}

type VectorFeature = GeoJSON.Feature<GeoJSON.Geometry, Record<string, unknown>>
type VectorLayers = Record<string, VectorFeature[]>

const VECTOR_LAYERS = ['water', 'landcover', 'landuse', 'waterway', 'transportation', 'boundary', 'place'] as const
const RASTER_CACHE_BYTES = 48 * 1024 * 1024
const SHADED_CACHE_BYTES = 32 * 1024 * 1024
const VECTOR_CACHE_TILES = 256
// Time after which a render goes back to the event loop
const TIME_BUDGET_MS = 8

class Interrupted extends Error {}

// Shared by every map: a request follows no map's signal, so the interruption of one map leaves the others their tiles
const rasterTiles = new TileCache<Promise<Blob | null>>(RASTER_CACHE_BYTES)
const vectorTiles = new TileCache<Promise<VectorLayers | null>>(VECTOR_CACHE_TILES)
// A shaded tile whose neighbors were all present: the edge of a tile depends on its neighbors
const shadedTiles = new TileCache<Uint8ClampedArray>(SHADED_CACHE_BYTES)
const tileJsonTemplates = new Map<string, Promise<string | null>>()

// The images of the basemaps of the initial views, rendered at deployment
const CACHE_DIRECTORY = `${BASEMAP_CACHE_DIRECTORY}/${import.meta.env.VITE_BASEMAP_BUILD_ID ?? 'dev'}`
const FINGERPRINT_PATTERN = /^[a-z0-9-]+$/
let cachedFingerprints: Promise<Set<string>> | null = null

// Read once per page; without the index, every map renders its basemap
function cacheIndex(): Promise<Set<string>> {
  cachedFingerprints ??= JsonFileLoader.loadJSON<unknown>(`${CACHE_DIRECTORY}/index.json`)
    .then(result => new Set(result.ok && Array.isArray(result.value) ? result.value.filter(item => typeof item === 'string') : []))
  return cachedFingerprints
}

// The cached image of a basemap whose fingerprint the index lists, once decoded; null leaves the map to the render
export async function cachedBasemap(fingerprint: string, signal: AbortSignal): Promise<Blob | null> {
  // The address comes from the fingerprint that the application computes, never from the index
  if (!FINGERPRINT_PATTERN.test(fingerprint) || !(await cacheIndex()).has(fingerprint) || signal.aborted) {
    return null
  }
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}${CACHE_DIRECTORY}/${fingerprint}.webp`, { signal })
    if (!response.ok) {
      return null
    }
    const image = await response.blob()
    const bitmap = await createImageBitmap(image)
    bitmap.close()
    return signal.aborted ? null : image
  }
  catch {
    return null
  }
}

// A tile that the network or the service refuses, or whose body does not read, leaves its area empty
async function fetchBody<T>(url: string, read: (response: Response) => Promise<T>): Promise<T | null> {
  try {
    const response = await fetch(url)
    return response.ok ? await read(response) : null
  }
  catch {
    return null
  }
}

function rasterTile(url: string): Promise<Blob | null> {
  const cached = rasterTiles.get(url)
  if (cached) {
    return cached
  }
  const promise = fetchBody(url, response => response.blob()).then((blob) => {
    if (blob) {
      rasterTiles.weigh(url, blob.size)
    }
    else {
      rasterTiles.delete(url)
    }
    return blob
  })
  rasterTiles.set(url, promise, 0)
  return promise
}

function vectorTile(url: string, x: number, y: number, zoom: number): Promise<VectorLayers | null> {
  const cached = vectorTiles.get(url)
  if (cached) {
    return cached
  }
  const promise = fetchBody(url, response => response.arrayBuffer()).then((buffer) => {
    const layers = buffer ? decodeVectorTile(buffer, x, y, zoom) : null
    if (!layers) {
      vectorTiles.delete(url)
    }
    return layers
  })
  vectorTiles.set(url, promise, 1)
  return promise
}

function decodeVectorTile(buffer: ArrayBuffer, x: number, y: number, zoom: number): VectorLayers | null {
  try {
    const tile = new VectorTile(new PbfReader(new Uint8Array(buffer)))
    const layers: VectorLayers = {}
    for (const name of VECTOR_LAYERS) {
      const layer = tile.layers[name]
      if (layer) {
        layers[name] = Array.from({ length: layer.length }, (_, i) => {
          const feature = layer.feature(i)
          const lines = feature.loadGeometry()
          if (name !== 'place') {
            // toGeoJSON reads the lines through this method. The name of a place in the margin of a tile keeps its position
            feature.loadGeometry = () => straightLines(lines, x, zoom, feature.extent) as typeof lines
          }
          return feature.toGeoJSON(x, y, zoom) as VectorFeature
        })
      }
    }
    return layers
  }
  catch {
    // A body that is not a vector tile counts as a missing tile
    return null
  }
}

function tileJsonTemplate(url: string): Promise<string | null> {
  let template = tileJsonTemplates.get(url)
  if (!template) {
    template = JsonFileLoader.loadUrl<{ tiles?: string[] }>(url)
      .then(result => (result.ok ? result.value.tiles?.[0] ?? null : null))
      .then((value) => {
        if (!value) {
          tileJsonTemplates.delete(url)
        }
        return value
      })
    tileJsonTemplates.set(url, template)
  }
  return template
}

function budget(signal: AbortSignal) {
  let last = performance.now()
  return async () => {
    if (performance.now() - last > TIME_BUDGET_MS) {
      await new Promise(resolve => setTimeout(resolve))
      last = performance.now()
    }
    if (signal.aborted) {
      throw new Interrupted()
    }
  }
}

// An extent in pixels of the image, in units of the canvas
const canvasExtent = ([[left, top], [right, bottom]]: Extent, pixelRatio: number): Extent => [[left / pixelRatio, top / pixelRatio], [right / pixelRatio, bottom / pixelRatio]]

// The tiles that cover the whole pixels of a frame, with their zoom
async function cover(frame: ProjectionFrame, canvas: CanvasDimensions, pixelRatio: number, { tileSize, maxZoom }: { tileSize: number, maxZoom: number }, yieldIfLate: () => Promise<void>): Promise<{ tiles: Array<[number, number]>, zoom: number }> {
  const zoom = zoomForFrame(frame, pixelRatio, tileSize, maxZoom)
  const coverage = coverFrame(frame.projection, canvasExtent(pixelExtent(frame.extent, canvas, pixelRatio), pixelRatio), zoom, pixelRatio)
  let step = coverage.next()
  while (!step.done) {
    await yieldIfLate()
    step = coverage.next()
  }
  return limitTiles(step.value, zoom)
}

async function decode(blob: Blob, tileSize: number): Promise<Uint8ClampedArray | null> {
  try {
    const bitmap = await createImageBitmap(blob)
    const canvas = new OffscreenCanvas(tileSize, tileSize)
    const context = canvas.getContext('2d')!
    context.drawImage(bitmap, 0, 0, tileSize, tileSize)
    bitmap.close()
    // eslint-disable-next-line no-restricted-properties -- the pixels of a satellite tile are colors to display; Firefox with privacy.resistFingerprinting returns false ones
    return context.getImageData(0, 0, tileSize, tileSize).data
  }
  catch {
    // An image that the browser cannot decode counts as a missing tile
    return null
  }
}

type RasterDefinition = Extract<BasemapSourceDefinition, { kind: 'raster' }>
type ReliefDefinition = Extract<BasemapSourceDefinition, { water: string }>
type VectorDefinition = Extract<BasemapSourceDefinition, { kind: 'vector' }>

// The tiles of the relief, null for a missing one
async function shadedRelief({ tiles: template }: ReliefDefinition, elevations: Map<string, Float32Array | null>, covered: Array<[number, number]>, grid: { n: number, zoom: number, tileSize: number }, yieldIfLate: () => Promise<void>) {
  const tiles = new Map<string, Uint8ClampedArray | null>()
  for (const [x, y] of covered) {
    const url = tileUrl(template, grid.zoom, x, y)
    let pixels = shadedTiles.get(url) ?? null
    if (!pixels) {
      const shaded = shadeTile(elevations, x, y, grid)
      pixels = shaded?.pixels ?? null
      if (shaded?.complete) {
        shadedTiles.set(url, shaded.pixels, shaded.pixels.byteLength)
      }
      await yieldIfLate()
    }
    tiles.set(`${x},${y}`, pixels)
  }
  return tiles
}

// The default precision of d3 shows the edge of the globe as a polygon
const OUTLINE_PRECISION = 0.1

// The land is what OpenStreetMap leaves out of the water, and any ground above 0 meters: a polder stays green, and an outline of the water that is too wide leaves the island its shape
async function drawRelief(source: ReliefDefinition, frames: ProjectionFrame[], options: BasemapRenderOptions, canvas: OffscreenCanvas, yieldIfLate: () => Promise<void>) {
  const { width, height, pixelRatio, zoomPixelRatio = pixelRatio } = options
  const context = canvas.getContext('2d')!
  const waterTemplate = tileJsonTemplate(BASEMAP_SOURCE_DEFINITIONS[source.water].tileJson)
  const counts = { elevations: 0, missingElevations: 0, foundElevations: 0, water: 0, missingWater: 0 }
  for (const frame of frames) {
    const { projection } = frame
    const pixels = pixelExtent(frame.extent, { width, height }, pixelRatio)
    if (!hasNonEmptyExtent(pixels)) {
      continue
    }
    const { tiles: covered, zoom } = await cover(frame, { width, height }, zoomPixelRatio, source, yieldIfLate)
    const grid = { n: 2 ** zoom, zoom, tileSize: source.tileSize }
    const [elevationTiles, waterTiles] = await Promise.all([
      Promise.all(covered.map(([x, y]) => elevationTile(source, zoom, x, y))),
      waterTemplate.then(template => Promise.all(covered.map(([x, y]) => (template ? vectorTile(tileUrl(template, zoom, x, y), x, y, zoom) : null)))),
    ])
    await yieldIfLate()
    const missingWater = waterTiles.filter(tile => tile === null).length
    counts.elevations += elevationTiles.length
    counts.missingElevations += elevationTiles.filter(tile => tile === null).length
    counts.foundElevations += elevationTiles.filter(tile => tile?.found).length
    counts.water += waterTiles.length
    counts.missingWater += missingWater

    // Each frame has its own image: a missing tile shows the water and the land of its frame, never those of a frame under it
    const [[left, top], [right, bottom]] = pixels
    const image = new OffscreenCanvas(right - left, bottom - top)
    const layers = image.getContext('2d')!
    const relief = layers.createImageData(image.width, image.height)
    const elevations = new Map(covered.map(([x, y], index) => [`${x},${y}`, elevationTiles[index]?.elevations ?? null]))
    const sample = sampleTiles(await shadedRelief(source, elevations, covered, grid, yieldIfLate), grid.n, grid.tileSize)
    const positions = tilePositions(projection, pixels, { zoom, pixelRatio, tileSize: grid.tileSize }, (px, py, fx, fy) => {
      sample(fx, fy, relief.data, ((py - top) * image.width + px - left) * 4)
    })
    while (!positions.next().done) {
      await yieldIfLate()
    }
    layers.putImageData(relief, 0, 0)

    // One pixel beyond the image: an edge of the frame is no edge of the globe
    const extent = canvasExtent([[left - 1, top - 1], [right + 1, bottom + 1]], pixelRatio)
    const path = geoPath(projection, layers)
    layers.globalCompositeOperation = 'destination-over'
    layers.setTransform(pixelRatio, 0, 0, pixelRatio, -left, -top)
    withClipExtent({ projection, extent }, () => {
      layers.beginPath()
      path(NORTH_CAP)
      waterTiles.forEach(tile => tile?.water?.forEach(feature => path(feature)))
    })
    layers.fillStyle = WATER_COLOR
    layers.fill()
    withClipExtent({ projection, extent }, () => {
      withPrecision(frame, OUTLINE_PRECISION, () => {
        layers.beginPath()
        path({ type: 'Sphere' })
      })
    })
    // The water covers a part of the pixels on the edge of the globe, where the land would show through
    layers.strokeStyle = WATER_COLOR
    layers.lineWidth = 2 / pixelRatio
    layers.stroke()
    layers.resetTransform()
    // Without its water, a frame would show the sea as land
    layers.fillStyle = missingWater > 0 ? WATER_COLOR : FLAT_LAND_COLOR
    layers.fillRect(0, 0, image.width, image.height)
    // Only the globe remains, with a smooth edge
    layers.globalCompositeOperation = 'destination-in'
    layers.fill()
    context.drawImage(image, left, top)
    await yieldIfLate()
  }
  // The service answers 404 over the open sea: a render without a single tile tells that its address has changed
  const missingElevations = counts.foundElevations > 0 ? counts.missingElevations : counts.elevations
  return { requested: counts.elevations + counts.water, missing: missingElevations + counts.missingWater }
}

async function drawRaster(source: RasterDefinition, frames: ProjectionFrame[], options: BasemapRenderOptions, canvas: OffscreenCanvas, yieldIfLate: () => Promise<void>) {
  const { width, height, pixelRatio, zoomPixelRatio = pixelRatio } = options
  const context = canvas.getContext('2d')!
  const output = context.createImageData(canvas.width, canvas.height)
  let requested = 0
  let missing = 0
  for (const frame of frames) {
    const pixels = pixelExtent(frame.extent, { width, height }, pixelRatio)
    if (!hasNonEmptyExtent(pixels)) {
      continue
    }
    const { tiles: coverage, zoom } = await cover(frame, { width, height }, zoomPixelRatio, source, yieldIfLate)
    const n = 2 ** zoom
    const covered = coverage.map(([x, y]): [number, number] => [((x % n) + n) % n, y])
    const tiles = new Map(await Promise.all(covered.map(async ([x, y]): Promise<[string, Uint8ClampedArray | null]> => {
      const blob = await rasterTile(tileUrl(source.tiles, zoom, x, y))
      return [`${x},${y}`, blob ? await decode(blob, source.tileSize) : null]
    })))
    await yieldIfLate()
    requested += tiles.size
    missing += [...tiles.values()].filter(data => data === null).length
    const sample = sampleTiles(tiles, n, source.tileSize)
    const positions = tilePositions(frame.projection, pixels, { zoom, pixelRatio, tileSize: source.tileSize }, (px, py, fx, fy) => {
      sample(fx, fy, output.data, (py * canvas.width + px) * 4)
    })
    while (!positions.next().done) {
      await yieldIfLate()
    }
  }
  context.putImageData(output, 0, 0)
  return { requested, missing }
}

async function drawVector(source: VectorDefinition, template: string, frames: ProjectionFrame[], options: BasemapRenderOptions, canvas: OffscreenCanvas, yieldIfLate: () => Promise<void>) {
  const { width, height, pixelRatio, zoomPixelRatio = pixelRatio, palette, locale } = options
  const context = canvas.getContext('2d')!
  const labels: PlaceLabel[] = []
  let requested = 0
  let missing = 0
  for (const [index, frame] of frames.entries()) {
    const { projection } = frame
    const pixels = pixelExtent(frame.extent, { width, height }, pixelRatio)
    if (!hasNonEmptyExtent(pixels)) {
      continue
    }
    const { tiles: covered, zoom } = await cover(frame, { width, height }, zoomPixelRatio, source, yieldIfLate)
    const n = 2 ** zoom
    const tiles = await Promise.all(covered.map(([x, y]) => vectorTile(tileUrl(template, zoom, ((x % n) + n) % n, y), ((x % n) + n) % n, y, zoom)))
    requested += tiles.length
    missing += tiles.filter(tile => tile === null).length
    const all = (name: typeof VECTOR_LAYERS[number]) => tiles.flatMap(tile => tile?.[name] ?? [])
    const path = geoPath(projection, context)
    // The clip of the projection ends on whole pixels too: inside a pixel, it would leave a seam between two frames
    const extent = canvasExtent(pixels, pixelRatio)
    const trace = (features: VectorFeature[]) => withClipExtent({ projection, extent }, () => {
      context.beginPath()
      features.forEach(feature => path(feature))
    })
    const fill = async (features: VectorFeature[], color: string) => {
      trace(features)
      context.fillStyle = color
      context.fill()
      await yieldIfLate()
    }
    const stroke = async (features: VectorFeature[], color: string, lineWidth: number, dash: number[] = []) => {
      trace(features)
      context.strokeStyle = color
      context.lineWidth = lineWidth
      context.setLineDash(dash)
      context.stroke()
      context.setLineDash([])
      await yieldIfLate()
    }
    const ofClass = (name: typeof VECTOR_LAYERS[number], ...classes: string[]) => all(name).filter(feature => classes.includes(String(feature.properties.class)))
    const [[left, top], [right, bottom]] = pixels
    context.save()
    context.beginPath()
    context.rect(left, top, right - left, bottom - top)
    context.clip()
    context.fillStyle = palette.land
    context.fillRect(left, top, right - left, bottom - top)
    context.scale(pixelRatio, pixelRatio)
    await fill(ofClass('landcover', 'wood', 'forest'), palette.wood)
    await fill(ofClass('landcover', 'grass', 'farmland'), palette.grass)
    await fill(ofClass('landcover', 'ice'), palette.ice)
    await fill(ofClass('landuse', 'residential'), palette.residential)
    await fill(all('water'), palette.water)
    await stroke(ofClass('waterway', 'river'), palette.water, 0.7)
    await stroke(ofClass('transportation', 'primary', 'trunk'), palette.majorRoad, 0.7)
    await stroke(ofClass('transportation', 'motorway'), palette.motorway, 1)
    await stroke(all('boundary').filter(feature => feature.properties.admin_level === 4 && !feature.properties.maritime), palette.region, 0.5, [3, 2])
    await stroke(all('boundary').filter(feature => feature.properties.admin_level === 2 && !feature.properties.maritime), palette.country, 1)
    context.restore()
    for (const feature of ofClass('place', 'city', 'town')) {
      const point = feature.geometry.type === 'Point' ? projection(feature.geometry.coordinates as [number, number]) : null
      const name = String(feature.properties[`name:${locale}`] ?? feature.properties['name:latin'] ?? feature.properties.name ?? '')
      if (point && name && inExtent(clampExtent(frame.extent, { width, height }), point)) {
        labels.push({ frame: index, x: point[0], y: point[1], name, city: feature.properties.class === 'city', rank: Number(feature.properties.rank ?? 99) })
      }
    }
  }
  context.scale(pixelRatio, pixelRatio)
  drawLabels(context, labels, frames, palette)
  return { requested, missing }
}

const labelFont = (city: boolean) => `${city ? 600 : 400} ${city ? 8.5 : 7.5}px system-ui, sans-serif`
const LABEL_OFFSET = 4
const LABEL_HALF_HEIGHT = 6
const dotRadius = (city: boolean) => (city ? 1.8 : 1.3)

function drawLabels(context: OffscreenCanvasRenderingContext2D, labels: PlaceLabel[], frames: ProjectionFrame[], palette: VectorPalette) {
  context.textBaseline = 'middle'
  // From the dot to the end of the text and its halo
  const boxOf = (label: PlaceLabel): CanvasRect => {
    context.font = labelFont(label.city)
    return {
      left: label.x - dotRadius(label.city),
      top: label.y - LABEL_HALF_HEIGHT,
      right: label.x + LABEL_OFFSET + context.measureText(label.name).width + 2,
      bottom: label.y + LABEL_HALF_HEIGHT,
    }
  }
  for (const { x, y, name, city } of labelsToDraw(labels, frames, boxOf)) {
    context.beginPath()
    context.arc(x, y, dotRadius(city), 0, 2 * Math.PI)
    context.fillStyle = palette.label
    context.fill()
    context.font = labelFont(city)
    context.lineWidth = 2.5
    context.strokeStyle = palette.labelHalo
    context.strokeText(name, x + LABEL_OFFSET, y)
    context.fillStyle = palette.label
    context.fillText(name, x + LABEL_OFFSET, y)
  }
}

// Draws the basemap of a source through the projection of each frame, in their order; an interrupted render returns null
export async function renderBasemap(frames: ProjectionFrame[], basemap: BasemapSource, options: BasemapRenderOptions): Promise<Result<BasemapImage, BasemapError> | null> {
  const canvas = new OffscreenCanvas(Math.round(options.width * options.pixelRatio), Math.round(options.height * options.pixelRatio))
  const yieldIfLate = budget(options.signal)
  try {
    let counts = { requested: 0, missing: 0 }
    if (basemap !== 'none') {
      const source = BASEMAP_SOURCE_DEFINITIONS[basemap]
      if ('water' in source) {
        counts = await drawRelief(source, frames, options, canvas, yieldIfLate)
      }
      else if (source.kind === 'raster') {
        counts = await drawRaster(source, frames, options, canvas, yieldIfLate)
      }
      else {
        const template = await tileJsonTemplate(source.tileJson)
        if (!template) {
          return err({ code: 'BASEMAP_SOURCE_UNREACHABLE', url: source.tileJson })
        }
        counts = await drawVector(source, template, frames, options, canvas, yieldIfLate)
      }
      await yieldIfLate()
      if (counts.requested > 0 && counts.missing === counts.requested) {
        return err({ code: 'BASEMAP_TILES_FAILED', missingTiles: counts.missing })
      }
    }
    return ok({ image: await canvas.convertToBlob({ type: 'image/png' }), missingTiles: counts.missing })
  }
  catch (error) {
    if (error instanceof Interrupted) {
      return null
    }
    throw error
  }
}
