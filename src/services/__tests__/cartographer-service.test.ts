import type { GeoDataConfig } from '@/types'
import type { TerritoryCode } from '@/types/branded'
import type { ProjectionParameters } from '@/types/projection-parameters'
import { geoPath } from 'd3-geo'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { allTerritoriesProvider, entryProviderOf } from '@/__tests__/test-utils'
import { Cartographer } from '@/services/rendering/cartographer-service'

describe('simplification of the territories at each render', () => {
  const config: GeoDataConfig = { dataPath: '/data/test-territories.json', metadataPath: '/data/test-metadata.json', territories: [] }
  // A square of 4 degrees with a notch of 1e-4 degree on its south side, a fraction of a pixel on a map of 800 pixels
  const ring = [[0, 0], [0, 4], [4, 4], [4, 0], [2.0001, 0], [2, 0.0001], [1.9999, 0], [0, 0]]
  const topology = {
    type: 'Topology',
    arcs: [ring],
    objects: { territories: { type: 'GeometryCollection', geometries: [{ type: 'Polygon', arcs: [[0]], properties: { code: 'XX', name: 'Test' } }] } },
  }
  const entries = [{ code: 'XX' as TerritoryCode, name: 'Test' }]
  const parameters: ProjectionParameters = { projectionId: 'mercator', center: [2, 2] }

  async function loadedCartographer() {
    vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(url === config.dataPath ? topology : {})))
    const cartographer = new Cartographer(config, {
      entryProvider: entryProviderOf(entries),
      parameterProvider: { getEffectiveParameters: () => parameters, getExportableParameters: () => parameters },
      activeTerritoryProvider: allTerritoriesProvider(entries),
    })
    await cartographer.init()
    return cartographer
  }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('draws each territory simplified to the scale of its projection, and its borders as a mesh', async () => {
    const cartographer = await loadedCartographer()
    const geoData = await cartographer.geoData.getCompleteData()
    const { svg } = await cartographer.render({ width: 800, height: 600 })
    const full = geoPath(cartographer.lastProjection!)(geoData.features[0]!)!
    const drawn = svg.querySelector('g.territories path[data-territory="XX"]')!.getAttribute('d')!
    const borders = [...svg.querySelectorAll('g.borders path')].map(path => path.getAttribute('d')!)

    expect(drawn.split('L').length).toBeLessThan(full.split('L').length)
    // A mesh is a line, without the closing command of a ring
    expect(borders).toHaveLength(1)
    expect(borders[0]).not.toContain('Z')
  })
})
