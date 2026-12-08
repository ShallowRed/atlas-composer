import type { TerritoryCode } from '@/types'
import type { ActiveTerritoryProvider } from '@/types/territory'

import { defineStore } from 'pinia'
import { computed, markRaw, ref } from 'vue'
import { ProjectionUIService } from '@/services/projection/projection-ui-service'
import { useAtlasStore } from '@/stores/atlas'

export const useViewStore = defineStore('view', () => {
  const getAtlasStore = () => useAtlasStore()

  const activeTerritoryCodes = ref<Set<TerritoryCode>>(new Set())

  const projectionGroups = computed(() => ProjectionUIService.getProjectionGroups())

  const projectionRecommendations = computed(() =>
    ProjectionUIService.getProjectionRecommendations(getAtlasStore().currentAtlasConfig?.projectionPreferences?.recommended),
  )

  function addTerritoryToComposite(territoryCode: TerritoryCode) {
    activeTerritoryCodes.value.add(territoryCode)
    activeTerritoryCodes.value = new Set(activeTerritoryCodes.value)
  }

  function removeTerritoryFromComposite(territoryCode: TerritoryCode) {
    activeTerritoryCodes.value.delete(territoryCode)
    activeTerritoryCodes.value = new Set(activeTerritoryCodes.value)
  }

  function setActiveTerritories(territoryCodes: TerritoryCode[]) {
    activeTerritoryCodes.value = new Set(territoryCodes)
  }

  const activeTerritoryProvider: ActiveTerritoryProvider = markRaw({
    getActiveTerritoryCodes: () => activeTerritoryCodes.value,
  })

  return {
    activeTerritoryCodes,
    activeTerritoryProvider,

    projectionGroups,
    projectionRecommendations,

    addTerritoryToComposite,
    removeTerritoryFromComposite,
    setActiveTerritories,
  }
})
