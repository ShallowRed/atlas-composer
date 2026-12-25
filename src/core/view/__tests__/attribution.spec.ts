import { describe, expect, it } from 'vitest'
import { BASEMAP_SOURCE_DEFINITIONS } from '@/core/basemap'
import { mapAttribution, mapAttributionSummary, OUTLINE_ATTRIBUTION } from '../attribution'

describe('attribution of a map', () => {
  it.each([
    [{ basemaps: [], outlines: true }, '©\u00A0OpenStreetMap, Natural Earth, USGS', `Outlines: ${OUTLINE_ATTRIBUTION}`],
    [{ basemaps: ['imagery'], outlines: false }, 'EOxCloudless by EOX', BASEMAP_SOURCE_DEFINITIONS.imagery.attribution],
    [{ basemaps: ['streets'], outlines: true }, 'OpenFreeMap, ©\u00A0OpenStreetMap, Natural Earth, USGS', `${BASEMAP_SOURCE_DEFINITIONS.streets.attribution} · Outlines: ${OUTLINE_ATTRIBUTION}`],
  ] as const)('cites the sources of %o, each name once in the summary', (layers, summary, attribution) => {
    expect(mapAttributionSummary(layers)).toBe(summary)
    expect(mapAttribution(layers)).toBe(attribution)
  })
})
