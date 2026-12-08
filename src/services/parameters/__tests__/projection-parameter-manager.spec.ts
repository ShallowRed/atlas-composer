import { beforeEach, describe, expect, it } from 'vitest'
import { createTerritoryCode } from '@/types/branded'
import { ProjectionParameterManager } from '../projection-parameter-manager'

const CODE = createTerritoryCode('FR-RE')

describe('projectionParameterManager', () => {
  let manager: ProjectionParameterManager

  beforeEach(() => {
    manager = new ProjectionParameterManager()
  })

  describe('effective parameters', () => {
    it('gives the parameters of the territory, with both positioning parameters', () => {
      manager.setTerritoryParameters(CODE, { rotate: [-55.5, 21, 0], parallels: [30, 40] })

      const effective = manager.getEffectiveParameters(CODE)

      expect(effective.rotate).toEqual([-55.5, 21, 0])
      expect(effective.center).toBeUndefined()
      expect(effective.parallels).toEqual([30, 40])
    })
  })

  describe('positioning writes', () => {
    it('replaces both parameters of the territory level', () => {
      manager.setTerritoryParameters(CODE, { center: [55.52, -21.13], projectionId: 'mercator' })
      manager.setTerritoryParameters(CODE, { rotate: [-55.52, 21.13, 0] })

      expect(manager.getTerritoryParameters(CODE)).toEqual({ projectionId: 'mercator', rotate: [-55.52, 21.13, 0] })
    })

    it('clears the positioning of the territory level', () => {
      manager.setTerritoryParameters(CODE, { rotate: [20, -30, 0], parallels: [40, 50] })
      manager.setTerritoryParameters(CODE, { rotate: undefined, center: undefined })

      expect(manager.getTerritoryParameters(CODE)).toEqual({ parallels: [40, 50] })
    })

    it('refuses rotate and center from the key setter', () => {
      expect(() => manager.setTerritoryParameter(CODE, 'center', [1, 2])).toThrow()
      expect(() => manager.setTerritoryParameter(CODE, 'rotate', [1, 2, 0])).toThrow()
    })
  })
})
