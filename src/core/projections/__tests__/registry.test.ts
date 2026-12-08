import { describe, expect, it } from 'vitest'

import { projectionRegistry } from '../registry'
import { ProjectionCategory } from '../types'

describe('projectionRegistry', () => {
  describe('singleton pattern', () => {
    it('should return the same instance', () => {
      const instance1 = projectionRegistry
      const instance2 = projectionRegistry
      expect(instance1).toBe(instance2)
    })
  })

  describe('get()', () => {
    it('should retrieve a projection by ID', () => {
      const projection = projectionRegistry.get('natural-earth')
      expect(projection).toBeDefined()
      expect(projection?.id).toBe('natural-earth')
    })

    it('should retrieve a projection by alias', () => {
      const projection = projectionRegistry.get('conicConformal')
      expect(projection).toBeDefined()
      expect(projection?.id).toBe('conic-conformal')
    })

    it('should return undefined for unknown projection', () => {
      const projection = projectionRegistry.get('unknown-projection')
      expect(projection).toBeUndefined()
    })

    it('should handle case-insensitive lookup', () => {
      const projection = projectionRegistry.get('MERCATOR')
      expect(projection).toBeDefined()
      expect(projection?.id).toBe('mercator')
    })
  })

  describe('getAll()', () => {
    it('should return all registered projections', () => {
      const projections = projectionRegistry.getAll()
      expect(projections.length).toBeGreaterThan(0)
    })

    // The basemap of the editor reads each pixel through the inverse of the projection
    it('gives each projection an inverse', () => {
      for (const definition of projectionRegistry.getAll()) {
        expect(typeof definition.create().invert, definition.id).toBe('function')
      }
    })

    it('should not contain duplicates', () => {
      const projections = projectionRegistry.getAll()
      const ids = projections.map(p => p.id)
      const uniqueIds = [...new Set(ids)]
      expect(ids.length).toBe(uniqueIds.length)
    })

    it('should return projections with all required properties', () => {
      const projections = projectionRegistry.getAll()
      projections.forEach((projection) => {
        expect(projection.id).toBeDefined()
        expect(projection.name).toBeDefined()
        expect(projection.category).toBeDefined()
        expect(projection.family).toBeDefined()
        expect(projection.capabilities).toBeDefined()
      })
    })
  })

  describe('getByCategory()', () => {
    it('should return conic projections', () => {
      const conicProjections = projectionRegistry.getByCategory(ProjectionCategory.CONIC)
      expect(conicProjections.length).toBeGreaterThan(0)
      conicProjections.forEach((proj) => {
        expect(proj.category).toBe(ProjectionCategory.CONIC)
      })
    })
  })

  describe('filter()', () => {
    it('should filter projections by capability', () => {
      const compositeProjections = projectionRegistry.filter({
        requiredCapabilities: { supportsComposite: true },
      })
      expect(compositeProjections.length).toBeGreaterThan(0)
      compositeProjections.forEach((proj) => {
        expect(proj.capabilities.supportsComposite).toBe(true)
      })
    })
  })

  describe('recommend()', () => {
    it('should return recommendations sorted by score', () => {
      const recommendations = projectionRegistry.recommend()
      expect(recommendations.length).toBeGreaterThan(0)

      // Check that scores are sorted in descending order
      for (let i = 1; i < recommendations.length; i++) {
        expect(recommendations[i - 1]!.score).toBeGreaterThanOrEqual(recommendations[i]!.score)
      }
    })

    it('should include projection, score and level', () => {
      const recommendations = projectionRegistry.recommend()
      recommendations.forEach((rec) => {
        expect(rec.projection).toBeDefined()
        expect(typeof rec.score).toBe('number')
        expect(rec.level).toBeDefined()
      })
    })

    it('should rank the recommended projections first', () => {
      const [topRecommendation] = projectionRegistry.recommend({
        recommended: ['natural-earth'],
      })

      expect(topRecommendation!.projection.id).toBe('natural-earth')
      expect(topRecommendation!.level).toBe('excellent')
    })

    it('should rate a projection without a preference as usable', () => {
      projectionRegistry.recommend().forEach((recommendation) => {
        expect(recommendation).toMatchObject({ level: 'usable', score: 50 })
      })
    })
  })

  describe('critical projections', () => {
    it('should have conic-conformal projection', () => {
      const projection = projectionRegistry.get('conic-conformal')
      expect(projection).toBeDefined()
    })

    it('should have albers projection', () => {
      const projection = projectionRegistry.get('albers')
      expect(projection).toBeDefined()
    })

    it('should have mercator projection', () => {
      const projection = projectionRegistry.get('mercator')
      expect(projection).toBeDefined()
    })
  })
})
