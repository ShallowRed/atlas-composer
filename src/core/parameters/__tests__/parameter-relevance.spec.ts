import type { ProjectionFamilyType } from '@/core/projections/types'
import { describe, expect, it } from 'vitest'
import { parameterRegistry } from '@/core/parameters'
import { ProjectionFamily } from '@/core/projections/types'

const FAMILIES = Object.values(ProjectionFamily)
const POSITIONED: ProjectionFamilyType[] = ['CYLINDRICAL', 'PSEUDOCYLINDRICAL', 'CONIC', 'AZIMUTHAL']

// A file written for d3 gives a cylindrical projection both center and rotate, and the loader applies both
const RELEVANT: Array<[string, ProjectionFamilyType[]]> = [
  ['center', ['CYLINDRICAL']],
  ['rotate', POSITIONED],
  ['parallels', ['CONIC']],
  ['scaleMultiplier', POSITIONED],
  ['translateOffset', POSITIONED],
  ['pixelClipExtent', POSITIONED],
  ['clipAngle', ['AZIMUTHAL']],
  ['precision', POSITIONED],
]

describe('relevance of the parameters', () => {
  it('covers each parameter of the registry', () => {
    expect(RELEVANT.map(([key]) => key).sort()).toEqual(parameterRegistry.getAll().map(({ key }) => key).filter(key => key !== 'projectionId').sort())
  })

  it.each(RELEVANT)('%s is relevant for its families', (key, families) => {
    expect(FAMILIES.filter(family => parameterRegistry.getConstraintsForFamily(key, family).relevant).sort()).toEqual([...families].sort())
  })
})
