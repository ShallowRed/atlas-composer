import { PROJECTION_CATALOG } from '@atlas-composer/specification'
import { describe, expect, it } from 'vitest'
import { projectionRegistry } from '@/core/projections/registry'

describe('projections of the site', () => {
  it('offers to a territory the projections that the editor composes', () => {
    const offered = projectionRegistry.getAll().filter(definition => definition.capabilities.supportsComposite).map(({ id }) => id)

    expect(offered.sort()).toEqual([
      'azimuthal-equal-area',
      'azimuthal-equidistant',
      'conic-conformal',
      'conic-equal-area',
      'conic-equidistant',
      'equirectangular',
      'mercator',
      'stereographic',
      'transverse-mercator',
    ])
  })

  it('holds each projection of the format', () => {
    const registered = new Set<string>(projectionRegistry.getAll().map(({ id }) => id))

    expect(Object.keys(PROJECTION_CATALOG).filter(id => !registered.has(id))).toEqual([])
  })
})
