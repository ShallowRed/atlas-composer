import type { GeoProjection } from 'd3-geo'
import type { CompositeProjection } from '@/services/projection/composite-projection'
import { describe, expect, it } from 'vitest'
import { openFreeWorldWithCartographer } from '@/__tests__/composite-utils'
import { MapOverlayService } from '@/services/rendering/map-overlay-service'
import { useCompositionStore } from '@/stores/composition'
import { useGeoDataStore } from '@/stores/geoData'

function render(renderedProjection?: GeoProjection) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  MapOverlayService.applyOverlays(svg, {
    showBorders: true,
    showLimits: false,
    viewMode: 'built-in-composite',
    width: 800,
    height: 600,
    renderedProjection,
  })
  return svg.querySelector('path.composition-border')
}

describe('composition borders of a built-in composite projection', () => {
  it('draws the borders of the rendered projection', () => {
    const projection = { getCompositionBorders: () => 'M10,20L30,40' } as unknown as GeoProjection

    expect(render(projection)?.getAttribute('d')).toBe('M10,20L30,40')
  })

  it('draws no border without a rendered projection', () => {
    expect(render()).toBeNull()
  })
})

describe('outlines of the insets on the main map', () => {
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
    MapOverlayService.applyOverlays(svg, { showBorders, showLimits: false, viewMode: 'composite-custom', width: 960, height: 500, customComposite })
    return svg.querySelectorAll('path.inset-outline').length
  }

  it('draws one outline by inset, with the borders and a main map only', async () => {
    expect(await outlinesWith(true)).toBe(2)
    expect(await outlinesWith(false)).toBe(0)
    expect(await outlinesWith(true, false)).toBe(0)
  })
})
