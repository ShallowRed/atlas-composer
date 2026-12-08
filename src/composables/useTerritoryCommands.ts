import type { ProjectionId, TerritoryCode } from '@/types/branded'
import { useParameterStore } from '@/stores/parameters'

export function useTerritoryCommands() {
  const parameterStore = useParameterStore()

  function changeTerritoryProjection(territoryCode: TerritoryCode, projectionId: ProjectionId) {
    parameterStore.changeTerritoryProjection(territoryCode, projectionId)
  }

  return {
    changeTerritoryProjection,
  }
}
