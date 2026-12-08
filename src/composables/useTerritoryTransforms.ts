import { computed } from 'vue'
import { useTerritoryCommands } from '@/composables/useTerritoryCommands'
import { useTerritoryData } from '@/composables/useTerritoryData'
import { useTerritoryVisibility } from '@/composables/useTerritoryVisibility'
import { useCompositionStore } from '@/stores/composition'
import { useViewStore } from '@/stores/view'

export function useTerritoryTransforms() {
  const territoryData = useTerritoryData()
  const territoryCommands = useTerritoryCommands()
  const territoryVisibility = useTerritoryVisibility()

  const compositionStore = useCompositionStore()
  const viewStore = useViewStore()

  const differsFromReference = computed(() => compositionStore.differsFromReference)

  const projectionRecommendations = computed(() => viewStore.projectionRecommendations)
  const projectionGroups = computed(() => viewStore.projectionGroups)

  return {
    territories: territoryData.territories,

    shouldShowEmptyState: territoryVisibility.shouldShowEmptyState,

    changeTerritoryProjection: territoryCommands.changeTerritoryProjection,

    differsFromReference,
    resetTransforms: compositionStore.resetTransforms,
    resetTerritoryToDefaults: compositionStore.resetTerritoryToDefaults,

    projectionRecommendations,
    projectionGroups,
  }
}
