import type { GeoStreamWrapper } from 'd3-geo'
import type { TerritoryContours } from './composition'
import { drawnDensity } from '@/core/measures'

export interface ScaleRatioEntry {
  code: string
  ratio: number
}

// Drawn-to-real surface ratio (px²/sr) of each framed territory relative to referenceCode, sorted largest first
export function computeScaleRatios(
  projections: ReadonlyMap<string, GeoStreamWrapper>,
  contours: TerritoryContours,
  referenceCode: string,
): ScaleRatioEntry[] {
  const densities = new Map<string, number>()

  for (const feature of contours.features) {
    const code = feature.properties.code
    const projection = projections.get(code)
    if (!projection) {
      continue
    }
    const density = drawnDensity(feature, projection)
    if (density !== null) {
      densities.set(code, density)
    }
  }

  const referenceDensity = densities.get(referenceCode)
  if (!referenceDensity) {
    return []
  }

  const entries: ScaleRatioEntry[] = []
  for (const [code, density] of densities) {
    const ratio = code === referenceCode ? 1 : density / referenceDensity
    if (Number.isFinite(ratio) && ratio > 0) {
      entries.push({ code, ratio })
    }
  }

  return entries.sort((a, b) => b.ratio - a.ratio || a.code.localeCompare(b.code))
}
