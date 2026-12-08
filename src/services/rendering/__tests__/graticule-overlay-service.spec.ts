import { describe, expect, it } from 'vitest'
import { entryProviderOf } from '@/__tests__/test-utils'
import { CompositeProjection } from '@/services/projection/composite-projection'
import { GraticuleOverlayService } from '@/services/rendering/graticule-overlay-service'

const parameters = { getEffectiveParameters: () => ({}), getExportableParameters: () => ({}) }
const emptyComposite = new CompositeProjection(entryProviderOf([]), parameters, { getActiveTerritoryCodes: () => new Set() })

function graticulePaths(customComposite?: CompositeProjection) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  GraticuleOverlayService.applyGraticuleOverlays(svg, {
    showGraticule: true,
    width: 800,
    height: 600,
    customComposite,
  })
  return svg.querySelectorAll('.graticule-overlays path').length
}

describe('graticule overlay', () => {
  it('draws nothing for a custom composite without an active territory', () => {
    expect(graticulePaths(emptyComposite)).toBe(0)
  })
})
