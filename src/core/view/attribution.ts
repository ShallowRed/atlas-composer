import type { DrawnBasemapSource } from '@/core/basemap'
import { BASEMAP_SOURCE_DEFINITIONS } from '@/core/basemap'

// All the sources of the outlines, listed in the README of preset-library, for each atlas: an atlas takes its outlines from one or several of them
export const OUTLINE_ATTRIBUTION = 'Natural Earth, USGS Global Islands, ©\u00A0OpenStreetMap contributors https://www.openstreetmap.org/copyright'
// Without a basemap, a narrow screen cuts the end of the summary: among these sources, the only one whose license asks for a credit comes first
const OUTLINE_SOURCES = ['©\u00A0OpenStreetMap', 'Natural Earth', 'USGS']

// The license asks for the source and its date
const DEPARTMENT_ATTRIBUTION = 'Departments: IGN, ADMIN EXPRESS COG CARTO PE 2026, Licence Ouverte 2.0'

interface DrawnLayers {
  basemaps: Iterable<DrawnBasemapSource>
  outlines: boolean
  departments?: boolean
}

// The full attribution of a map, complete without a link, or an empty string for a map that shows none of these layers
export function mapAttribution({ basemaps, outlines, departments }: DrawnLayers): string {
  return [
    ...Array.from(basemaps, source => BASEMAP_SOURCE_DEFINITIONS[source].attribution),
    ...(outlines ? [`Outlines: ${OUTLINE_ATTRIBUTION}`] : []),
    ...(departments ? [DEPARTMENT_ATTRIBUTION] : []),
  ].join(' · ')
}

// The names of the sources, each once, on one line under the map, which opens to the full attribution. The IGN, whose license asks for a credit too, comes before the sources that this line always cites
export function mapAttributionSummary({ basemaps, outlines, departments }: DrawnLayers): string {
  return [...new Set([
    ...(departments ? ['IGN'] : []),
    ...Array.from(basemaps, source => BASEMAP_SOURCE_DEFINITIONS[source].attributionSummary).flat(),
    ...(outlines ? OUTLINE_SOURCES : []),
  ])].join(', ')
}
