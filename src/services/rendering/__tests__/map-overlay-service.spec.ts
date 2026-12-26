import type { CompositeProjection } from '@/services/projection/composite-projection'
import type { AtlasId } from '@/types/branded'
import { geoPath } from 'd3-geo'
import { describe, expect, it } from 'vitest'
import { openAtlasWithCartographer, openFreeWorldWithCartographer } from '@/__tests__/composite-utils'
import { boxOutline } from '@/core/zones'
import { MapOverlayService } from '@/services/rendering/map-overlay-service'
import { useCompositionStore } from '@/stores/composition'
import { useGeoDataStore } from '@/stores/geoData'

describe('outlines of the insets on the maps that they enlarge', () => {
  async function outlinesWith(mainMap: boolean, showBorders = true) {
    await openFreeWorldWithCartographer()
    const compositionStore = useCompositionStore()
    const caribbean = compositionStore.addZone([[-90, 7], [-58, 28]])
    compositionStore.addZone([[-62, 15.8], [-61, 16.6]])
    compositionStore.addZone([[-85, 20], [-74, 24]])
    compositionStore.recomposeProposal({ mainMap: mainMap ? caribbean : null })
    const customComposite = useGeoDataStore().cartographer!.customComposite as CompositeProjection
    customComposite.build(960, 500)
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    MapOverlayService.applyOverlays(svg, { showBorders, showLimits: false, width: 960, height: 500, customComposite })
    return svg.querySelectorAll('path.inset-outline').length
  }

  it('draws the outline of each zone on the main map, or on the zone that contains it, with the borders', async () => {
    expect(await outlinesWith(true)).toBe(2)
    expect(await outlinesWith(false)).toBe(2)
    expect(await outlinesWith(true, false)).toBe(0)
  })

  it('draws the outline of a zone traced on a territory on the map of this territory', async () => {
    const { cartographer } = await openAtlasWithCartographer('france' as AtlasId)
    const inset = useCompositionStore().addZone([[1.45, 48.12], [3.56, 49.24]])
    const customComposite = cartographer!.customComposite as CompositeProjection
    customComposite.build(960, 500)
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    MapOverlayService.applyOverlays(svg, { showBorders: true, showLimits: false, width: 960, height: 500, customComposite })
    const outlines = [...svg.querySelectorAll('path.inset-outline')].map(path => path.getAttribute('d'))

    expect(outlines).toEqual([geoPath(customComposite.getSubProjectionData('FR-MET')!.projection)(boxOutline([[1.45, 48.12], [3.56, 49.24]]))])
    expect(customComposite.getCompositionBorders().at(-1)!.territoryCode).toBe(inset)
  })
})
