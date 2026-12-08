import { describe, expect, it } from 'vitest'

import { ProjectionFactory } from '../factory'
import { projectionRegistry } from '../registry'

describe('registry + factory integration', () => {
  describe('full workflow: filter → recommend → create', () => {
    it('should create projections from filtered results', () => {
      const filtered = projectionRegistry.filter({
        requiredCapabilities: { supportsComposite: true },
      })

      expect(filtered.length).toBeGreaterThan(0)

      filtered.forEach((definition) => {
        const projection = ProjectionFactory.create({ projection: definition })
        expect(projection).toBeDefined()
      })
    })

    it('should create projections from recommendations', () => {
      const recommendations = projectionRegistry.recommend({
        requiredCapabilities: { supportsComposite: true },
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

  describe('registry workflows', () => {
    it('should create all projections from registry', () => {
      const projections = projectionRegistry.getAll()

      expect(projections.length).toBeGreaterThan(0)

      projections.forEach((definition) => {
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
})
