import type { AtlasId, ProjectionId } from '@/types/branded'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { startApplication } from '@/__tests__/composite-utils'
import { getAtlasConfig } from '@/core/atlases/registry'
import { useAtlasStore } from '@/stores/atlas'
import { useViewStore } from '@/stores/view'

const FRANCE = 'france' as AtlasId

describe('view store', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('projectionRecommendations', () => {
    it('marks the projections that the atlas recommends', async () => {
      await startApplication(FRANCE)
      useAtlasStore().currentAtlasConfig = { ...getAtlasConfig(FRANCE), projectionPreferences: { recommended: ['conic-equal-area' as ProjectionId] } }

      const levels = Object.fromEntries(useViewStore().projectionRecommendations.map(({ projection, level }) => [projection.id, level]))

      expect(levels['conic-equal-area']).toBe('excellent')
      expect(levels.mercator).not.toBe('excellent')
    })
  })
})
