import type { GeoProjection } from 'd3-geo'
import type { ProjectionDefinition, ProjectionRecommendation } from '@/core/projections/types'
import { describe, expect, it } from 'vitest'
import { useProjectionRecommendations } from '@/composables/useProjectionRecommendations'
import { ProjectionCategory, ProjectionFamily } from '@/core/projections/types'
import { createProjectionId } from '@/types/branded'

function makeRecommendation(id: string, level: ProjectionRecommendation['level']): ProjectionRecommendation {
  const projection: ProjectionDefinition = {
    id: createProjectionId(id),
    name: id,
    description: id,
    category: ProjectionCategory.CONIC,
    family: ProjectionFamily.CONIC,
    create: () => ({} as GeoProjection),
    capabilities: { preserves: ['angle'], supportsComposite: true },
  }
  return { projection, level, score: 100 }
}

describe('useProjectionRecommendations', () => {
  it('orders star icons strictly from excellent (filled) to good (half) to usable (outline)', () => {
    const recommendations = [
      makeRecommendation('best', 'excellent'),
      makeRecommendation('good', 'good'),
      makeRecommendation('ok', 'usable'),
    ]
    const { getBadge, getCssClass, getLevel } = useProjectionRecommendations(recommendations)

    expect(getBadge(createProjectionId('best'))).toBe('ri-star-fill')
    expect(getBadge(createProjectionId('good'))).toBe('ri-star-half-line')
    expect(getBadge(createProjectionId('ok'))).toBe('ri-star-line')
    expect(getBadge(createProjectionId('none'))).toBe('')

    expect(getCssClass(createProjectionId('best'))).toBe('text-success')
    expect(getCssClass(createProjectionId('good'))).toBe('text-info')
    expect(getCssClass(createProjectionId('ok'))).toBe('text-base-content/70')

    expect(getLevel(createProjectionId('best'))).toBe('excellent')
    expect(getLevel(createProjectionId('good'))).toBe('good')
    expect(getLevel(createProjectionId('ok'))).toBe('usable')
    expect(getLevel(createProjectionId('none'))).toBeUndefined()
  })
})
