import { terrariumElevations, tileOf, tileUrl } from '@/core/basemap'
import { TileCache } from '@/services/rendering/tile-cache'

const CACHE_BYTES = 32 * 1024 * 1024
// The order of the bytes of an image depends on the browser
const BYTE_ORDERS = { RGBA: 'RGB', RGBX: 'RGB', BGRA: 'BGR', BGRX: 'BGR' } as const
const SOUTHERN_LIMIT = -85

interface ElevationTile {
  // The altitude of each pixel, in meters
  elevations: Float32Array
  // The service holds this tile: it has none over the open sea
  found: boolean
}

// Shared by every map: a request follows no map's signal, so the interruption of one map leaves the others their tiles
const tiles = new TileCache<Promise<ElevationTile | null>>(CACHE_BYTES)
// The addresses without a tile: they outlive the cache, which holds fewer tiles than a large view
const seaTiles = new Set<string>()

// Browsers that resist fingerprinting add noise to the pixels that a canvas reads back, and one unit of red is 256 meters: the tile is read without a canvas
async function decode(image: Blob, tileSize: number): Promise<Float32Array | null> {
  const bitmap = await createImageBitmap(image, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const frame = new VideoFrame(bitmap, { timestamp: 0 })
  try {
    const order = BYTE_ORDERS[frame.format as keyof typeof BYTE_ORDERS]
    if (!order || bitmap.width !== tileSize || bitmap.height !== tileSize) {
      return null
    }
    const bytes = new Uint8Array(frame.allocationSize())
    await frame.copyTo(bytes)
    return terrariumElevations(bytes, order)
  }
  finally {
    frame.close()
    bitmap.close()
  }
}

function seaTile(tileSize: number): ElevationTile {
  return { elevations: new Float32Array(tileSize * tileSize), found: false }
}

// Mapterhorn ends at 85° south, before the edge of the Web Mercator square: the rows beyond repeat the last one
function extendSouth(elevations: Float32Array, zoom: number, y: number, tileSize: number): void {
  const rows = Math.floor((tileOf([0, SOUTHERN_LIMIT], zoom)[1] - y) * tileSize)
  if (rows < 1) {
    return
  }
  for (let row = rows; row < tileSize; row++) {
    elevations.copyWithin(row * tileSize, (rows - 1) * tileSize, rows * tileSize)
  }
}

async function load(url: string, zoom: number, y: number, tileSize: number): Promise<ElevationTile | null> {
  // Firefox has no VideoFrame when it resists fingerprinting: its tiles count as missing
  if (!('VideoFrame' in globalThis)) {
    return null
  }
  try {
    const response = await fetch(url)
    if (response.status === 404) {
      seaTiles.add(url)
      return seaTile(tileSize)
    }
    const elevations = response.ok ? await decode(await response.blob(), tileSize) : null
    if (elevations) {
      extendSouth(elevations, zoom, y, tileSize)
    }
    return elevations && { elevations, found: true }
  }
  catch {
    // A tile that the network refuses, or whose body is not an image, counts as a missing tile
    return null
  }
}

// The altitudes of a tile, null when it is missing
export function elevationTile({ tiles: template, tileSize }: { tiles: string, tileSize: number }, zoom: number, x: number, y: number): Promise<ElevationTile | null> {
  const url = tileUrl(template, zoom, x, y)
  if (seaTiles.has(url)) {
    return Promise.resolve(seaTile(tileSize))
  }
  const cached = tiles.get(url)
  if (cached) {
    return cached
  }
  const promise = load(url, zoom, y, tileSize).then((tile) => {
    if (tile) {
      tiles.weigh(url, tile.elevations.byteLength)
    }
    else {
      tiles.delete(url)
    }
    return tile
  })
  tiles.set(url, promise, 0)
  return promise
}
