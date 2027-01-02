import type { GeoBounds, GeoBoundsArray, InvertOptions, InvertResult, SubProjectionEntry } from '../types'

import { boundsFromArray, isPointInBounds } from '../bounds/checker'
import { inExtent } from '../bounds/clip-extent'

function normalizeBounds(bounds: GeoBounds | GeoBoundsArray): GeoBounds {
  if ('minLon' in bounds) {
    return bounds
  }
  return boundsFromArray(bounds)
}

type ClipExtent = [[number, number], [number, number]]

const ROUND_TRIP_TOLERANCE = 0.5

function clipExtentOf({ projection }: SubProjectionEntry): ClipExtent | undefined {
  return projection.clipExtent?.() ?? undefined
}

function sameClipExtent(a: ClipExtent | undefined, b: ClipExtent): boolean {
  if (!a) {
    return false
  }
  return a[0][0] === b[0][0] && a[0][1] === b[0][1] && a[1][0] === b[1][0] && a[1][1] === b[1][1]
}

function invertInEntry(
  entry: SubProjectionEntry,
  screenCoords: [number, number],
  tolerance: number,
  debug: boolean,
): InvertResult | null {
  const { bounds, id, projection } = entry
  if (!projection.invert) {
    return null
  }

  let result: [number, number] | null
  try {
    result = projection.invert(screenCoords)
  }
  catch (error) {
    if (debug) {
      console.warn(`[Invert] Error in ${id}:`, error)
    }
    return null
  }

  if (!result || !Array.isArray(result) || result.length < 2) {
    return null
  }

  const [lon, lat] = result
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lat) > 90) {
    return null
  }

  if (bounds && !isPointInBounds(lon, lat, normalizeBounds(bounds), tolerance)) {
    if (debug) {
      console.log(`[Invert] Rejected ${id}: [${lon}, ${lat}] outside bounds`)
    }
    return null
  }

  const projected = projection(result)
  if (
    !projected
    || !(Math.abs(projected[0] - screenCoords[0]) <= ROUND_TRIP_TOLERANCE)
    || !(Math.abs(projected[1] - screenCoords[1]) <= ROUND_TRIP_TOLERANCE)
  ) {
    if (debug) {
      console.log(`[Invert] Rejected ${id}: [${screenCoords[0]}, ${screenCoords[1]}] outside globe`)
    }
    return null
  }

  if (debug) {
    console.log(`[Invert] Matched ${id}: [${screenCoords[0]}, ${screenCoords[1]}] -> [${lon}, ${lat}]`)
  }
  return { coordinates: result, territoryId: id }
}

export function invertWithBoundsValidation(
  screenCoords: [number, number],
  entries: SubProjectionEntry[],
  options: InvertOptions = {},
): InvertResult | null {
  const { tolerance = 0.01, debug = false } = options
  const [x, y] = screenCoords

  // A sub-projection drawn later covers the ones before it: the last one whose clip extent contains the pixel draws it, and a sub-projection without clip extent draws every pixel
  const topmostFirst = [...entries].reverse()
  const top = topmostFirst.find((entry) => {
    const clipExtent = clipExtentOf(entry)
    return !clipExtent || inExtent(clipExtent, [x, y])
  })
  if (!top) {
    if (debug) {
      console.log(`[Invert] No sub-projection inverts [${x}, ${y}]`)
    }
    return null
  }

  // The sub-projections of a shared frame draw it together, each its own territory: the pixel belongs to the one whose bounds contain its inverse
  const topClipExtent = clipExtentOf(top)
  const candidates = topClipExtent ? topmostFirst.filter(entry => sameClipExtent(clipExtentOf(entry), topClipExtent)) : [top]
  for (const entry of candidates) {
    const result = invertInEntry(entry, screenCoords, tolerance, debug)
    if (result) {
      return result
    }
  }
  return null
}
