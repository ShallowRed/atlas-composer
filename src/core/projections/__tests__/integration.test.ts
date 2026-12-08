import { describe, expect, it } from 'vitest'

import { ProjectionFactory } from '../factory'
import { projectionRegistry } from '../registry'
import { ProjectionStrategy } from '../types'

describe('registry + factory integration', () => {
  describe('full workflow: filter → recommend → create', () => {
    it('should create projections from filtered results', () => {
      const filtered = projectionRegistry.filter({
        viewMode: 'composite-custom',
      })

      expect(filtered.length).toBeGreaterThan(0)

      filtered.forEach((definition) => {
        const projection = ProjectionFactory.create({ projection: definition })
        expect(projection).toBeDefined()
      })
    })

    it('should create projections from recommendations', () => {
      const recommendations = projectionRegistry.recommend({
        viewMode: 'composite-custom',
      })

      expect(recommendations.length).toBeGreaterThan(0)

      recommendations.forEach((recommendation) => {
        const projection = ProjectionFactory.create({
          projection: recommendation.projection,
        })
        expect(projection).toBeDefined()
        expect(typeof projection).toBe('function')
      })
    })
  })

  describe('strategy-specific workflows', () => {
    it('should create all D3 builtin projections from registry', () => {
      const builtinProjections = projectionRegistry.getByStrategy(
        ProjectionStrategy.D3_BUILTIN,
      )

      expect(builtinProjections.length).toBeGreaterThan(0)

      builtinProjections.forEach((definition) => {
        const projection = ProjectionFactory.create({ projection: definition })
        expect(projection).toBeDefined()
        expect(typeof projection).toBe('function')
      })
    })

    it('should create all D3 composite projections from registry', () => {
      const compositeProjections = projectionRegistry.getByStrategy(
        ProjectionStrategy.D3_COMPOSITE,
      )

      expect(compositeProjections.length).toBeGreaterThan(0)

      compositeProjections.forEach((definition) => {
        const projection = ProjectionFactory.create({ projection: definition })
        expect(projection).toBeDefined()
        expect(typeof projection).toBe('function')
      })
    })
  })

  describe('category-specific workflows', () => {
    it('should create conic projections from registry', () => {
      const conicProjections = projectionRegistry.getByCategory('CONIC')

      expect(conicProjections.length).toBeGreaterThan(0)

      conicProjections.forEach((definition) => {
        const projection = ProjectionFactory.create({ projection: definition })
        expect(projection).toBeDefined()
      })
    })

    it('should create cylindrical projections from registry', () => {
      const cylindricalProjections = projectionRegistry.getByCategory('CYLINDRICAL')

      expect(cylindricalProjections.length).toBeGreaterThan(0)

      cylindricalProjections.forEach((definition) => {
        const projection = ProjectionFactory.create({ projection: definition })
        expect(projection).toBeDefined()
      })
    })

    it('should create composite projections from registry', () => {
      const compositeProjections = projectionRegistry.getByCategory('COMPOSITE')

      expect(compositeProjections.length).toBeGreaterThan(0)

      compositeProjections.forEach((definition) => {
        const projection = ProjectionFactory.create({ projection: definition })
        expect(projection).toBeDefined()
        expect(typeof projection).toBe('function')
      })
    })
  })

  describe('projection parameter application', () => {
    it('should apply parameters to projections from registry', () => {
      const definition = projectionRegistry.get('mercator')
      expect(definition).toBeDefined()

      const projection = ProjectionFactory.create({
        projection: definition!,
        parameters: {
          scale: 1000,
          center: [2, 46],
          translate: [500, 300],
        },
      })

      expect(projection).toBeDefined()
      expect(projection!.scale()).toBe(1000)
      expect(projection!.center()).toEqual([2, 46])
      expect(projection!.translate()).toEqual([500, 300])
    })

    it('should apply default parameters from definition', () => {
      // Use a non-composite projection for this test
      const definition = projectionRegistry.get('mercator')
      expect(definition).toBeDefined()

      const projection = ProjectionFactory.create({
        projection: definition!,
      })

      expect(projection).toBeDefined()

      if (definition!.defaultParameters?.center && typeof projection!.center === 'function') {
        expect(projection!.center()).toBeDefined()
      }
    })
  })

  describe('createById with registry lookup', () => {
    it('should create projection from registry by ID', () => {
      const definition = projectionRegistry.get('mercator')
      expect(definition).toBeDefined()

      const projection = ProjectionFactory.createById('mercator')
      expect(projection).toBeDefined()
      expect(typeof projection).toBe('function')
    })

    it('should create projection from registry by alias', () => {
      const definition = projectionRegistry.get('conicConformal')
      expect(definition).toBeDefined()

      // Create using convenience method
      const projection = ProjectionFactory.createById('conicConformal')
      expect(projection).toBeDefined()
      expect(typeof projection).toBe('function')
    })

    it('should return null for unknown projection', () => {
      const definition = projectionRegistry.get('unknown-projection')
      expect(definition).toBeUndefined()

      const projection = ProjectionFactory.createById('unknown-projection')
      expect(projection).toBeNull()
    })
  })

  describe('real-world scenarios', () => {
    it('should handle view mode transitions', () => {
      const compositeRecommendations = projectionRegistry.recommend({
        viewMode: 'composite-custom',
      })
      expect(compositeRecommendations.length).toBeGreaterThan(0)

      const compositeProjection = ProjectionFactory.create({
        projection: compositeRecommendations[0]!.projection,
      })
      expect(compositeProjection).toBeDefined()

      // Unified mode recommendation
      const unifiedRecommendations = projectionRegistry.recommend({
        viewMode: 'unified',
      })
      expect(unifiedRecommendations.length).toBeGreaterThan(0)

      const unifiedProjection = ProjectionFactory.create({
        projection: unifiedRecommendations[0]!.projection,
      })
      expect(unifiedProjection).toBeDefined()
    })
  })
})
