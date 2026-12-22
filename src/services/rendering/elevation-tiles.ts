import { decode as decodePng } from 'fast-png'
import { terrariumElevations } from '@/core/basemap'
import { TileCache } from '@/services/rendering/tile-cache'

const CACHE_BYTES = 32 * 1024 * 1024

// Shared by every map: a request follows no map's signal, so the interruption of one map leaves the others their tiles
const tiles = new TileCache<Promise<Float32Array | null>>(CACHE_BYTES)

// Browsers that resist fingerprinting add noise to the pixels that a canvas reads back, and one unit of red is 256 meters: the PNG is decoded without a canvas
async function load(url: string): Promise<Float32Array | null> {
  try {
    const response = await fetch(url)
    const png = response.ok ? decodePng(new Uint8Array(await response.arrayBuffer())) : null
    return png && png.depth === 8 && png.channels >= 3 ? terrariumElevations(png.data, png.channels) : null
  }
  catch {
    // A tile that the network refuses, or whose body is not a PNG, counts as a missing tile
    return null
  }
}

// The altitudes of the pixels of a tile, null when it is missing
export function elevationTile(url: string): Promise<Float32Array | null> {
  const cached = tiles.get(url)
  if (cached) {
    return cached
  }
  const promise = load(url).then((elevations) => {
    if (elevations) {
      tiles.weigh(url, elevations.byteLength)
    }
    else {
      tiles.delete(url)
    }
    return elevations
  })
  tiles.set(url, promise, 0)
  return promise
}
