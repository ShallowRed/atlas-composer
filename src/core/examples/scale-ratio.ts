import type { GeoStreamWrapper } from 'd3-geo'
import type { TerritoryContours } from './composition'
import { geoArea, geoPath } from 'd3-geo'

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
    const sphereArea = geoArea(feature)
    const drawnArea = geoPath(projection).area(feature)
    const density = drawnArea / sphereArea
    if (sphereArea > 0 && drawnArea > 0 && Number.isFinite(density) && density > 0) {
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
