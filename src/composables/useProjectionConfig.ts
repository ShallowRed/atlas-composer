import type { ProjectionFamilyType } from '@/core/projections/types'
import type { TerritoryCode } from '@/types/branded'
import { useI18n } from 'vue-i18n'
import { DEFAULT_TERRITORY_PROJECTION_ID } from '@/core/projections/defaults'
import { projectionRegistry } from '@/core/projections/registry'
import { ProjectionFamily } from '@/core/projections/types'
import { useParameterStore } from '@/stores/parameters'

export function useProjectionConfig() {
  const parameterStore = useParameterStore()
  const { t } = useI18n()

  function getTerritoryProjection(territoryCode: string) {
    return parameterStore.getTerritoryProjection(territoryCode as TerritoryCode) || DEFAULT_TERRITORY_PROJECTION_ID
  }

  // The family of the projection of a territory gives the domains of its parameters
  function getTerritoryFamily(territoryCode: string): ProjectionFamilyType {
    return projectionRegistry.get(getTerritoryProjection(territoryCode))?.family ?? ProjectionFamily.AZIMUTHAL
  }

  function getTerritoryProjectionName(territoryCode: string): string {
    const projectionId = getTerritoryProjection(territoryCode)
    return t(projectionRegistry.get(projectionId)?.name ?? projectionId)
  }

  return {
    getTerritoryProjection,
    getTerritoryFamily,
    getTerritoryProjectionName,
  }
}
