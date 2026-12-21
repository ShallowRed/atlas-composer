import type { GeoBounds } from '@atlas-composer/specification'
import type { Extent, InvertibleProjection } from '@/core/frames'
import { inExtent } from '@atlas-composer/projection-core'
import { hasNonEmptyExtent, invertOnGlobe } from '@/core/frames'

export interface ProjCommands {
  pipeline: string
  cct: string
  pyproj: string
  ogr2ogr: string
}

const AXISSWAP_STEP = '+step +proj=axisswap +order=2,1'

function formatCoord(value: number): string {
  // + 0 turns -0 into 0
  return String(Number(value.toFixed(4)) + 0)
}

function boundsMidpoint([[minLon, minLat], [maxLon, maxLat]]: GeoBounds): [number, number] {
  const rawLon = minLon <= maxLon ? (minLon + maxLon) / 2 : (minLon + maxLon + 360) / 2
  const lon = rawLon > 180 ? rawLon - 360 : rawLon
  return [lon, (minLat + maxLat) / 2]
}

// Midpoint of bounds when it projects inside clipExtent; else the geographic point at the center of clipExtent
export function samplePointInFrame(
  projection: InvertibleProjection,
  clipExtent: Extent,
  bounds?: GeoBounds,
): [number, number] | null {
  if (!hasNonEmptyExtent(clipExtent)) {
    return null
  }
  const projectsInside = (point: [number, number]): boolean => {
    const projected = projection(point)
    return projected !== null
      && Number.isFinite(projected[0])
      && Number.isFinite(projected[1])
      && inExtent(clipExtent, projected)
  }

  if (bounds) {
    const midpoint = boundsMidpoint(bounds)
    if (projectsInside(midpoint)) {
      return midpoint
    }
  }

  const center: [number, number] = [
    (clipExtent[0][0] + clipExtent[1][0]) / 2,
    (clipExtent[0][1] + clipExtent[1][1]) / 2,
  ]
  const inverted = invertOnGlobe(projection, center)
  return inverted && projectsInside(inverted) ? inverted : null
}

// Formats a PROJ pipeline as multi-line PROJ, cct, pyproj and ogr2ogr commands for a sample longitude/latitude
export function buildProjCommands(
  pipeline: string,
  sample: [number, number],
  code: string,
): ProjCommands {
  const lon = formatCoord(sample[0])
  const lat = formatCoord(sample[1])
  const parts = pipeline.split(' +step ')

  const multiLinePipeline = parts.join('\n  +step ')
  const cct = `echo "${lon} ${lat} 0 0" | cct -d 4 \\\n  ${parts.join(' \\\n  +step ')}`

  const pyLines = parts
    .map((part, index) => {
      const prefix = index === 0 ? '' : '+step '
      const suffix = index < parts.length - 1 ? ' ' : ''
      return `    "${prefix}${part}${suffix}"`
    })
    .join('\n')
  const pyproj = `from pyproj import Transformer\n\npipeline = (\n${pyLines}\n)\nx, y = Transformer.from_pipeline(pipeline).transform(${lon}, ${lat})`

  const ogrPipeline = `${pipeline.replace(/^\+proj=pipeline\b/, `+proj=pipeline ${AXISSWAP_STEP}`)} ${AXISSWAP_STEP}`
  const slug = code.toLowerCase().replace(/[^a-z0-9-]+/g, '-')
  const ogr2ogr = `ogr2ogr -s_srs EPSG:4326 -ct '${ogrPipeline}' ${slug}-projected.geojson ${slug}.geojson`

  return {
    pipeline: multiLinePipeline,
    cct,
    pyproj,
    ogr2ogr,
  }
}
