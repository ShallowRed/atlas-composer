import type { GeoStreamWrapper } from 'd3-geo'
import type { TerritoryContours } from './composition'
import { drawnDensity } from '@/core/measures'

export interface ScaleRatioEntry {
  code: string
  ratio: number
}

// Drawn-to-real surface ratio (px²/sr) of each framed territory relative to the smallest one, sorted largest first
export function computeScaleRatios(
  projections: ReadonlyMap<string, GeoStreamWrapper>,
  contours: TerritoryContours,
): ScaleRatioEntry[] {
  const densities = new Map<string, number>()

  for (const feature of contours.features) {
    const code = feature.properties.code
    const projection = projections.get(code)
    if (!projection) {
      continue
    }
    const density = drawnDensity(feature, projection)
    if (density !== null && Number.isFinite(density) && density > 0) {
      densities.set(code, density)
    }
  }

  const smallest = Math.min(...densities.values())
  return [...densities]
    .map(([code, density]) => ({ code, ratio: density / smallest }))
    .sort((a, b) => b.ratio - a.ratio || a.code.localeCompare(b.code))
}
