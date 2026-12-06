import type { ViewState } from '@/core/view'
import { computed } from 'vue'
import { isFreeWorld } from '@/core/atlases/utils'
import { ViewOrchestrationService } from '@/core/view'
import { useAtlasStore } from '@/stores/atlas'
import { useViewStore } from '@/stores/view'

export function useViewState() {
  const atlasStore = useAtlasStore()
  const viewStore = useViewStore()

  const isCompositeCustomMode = computed(() =>
    viewStore.viewMode === 'composite-custom',
  )

  const isCompositeExistingMode = computed(() =>
    viewStore.viewMode === 'built-in-composite',
  )

  const isSplitMode = computed(() =>
    viewStore.viewMode === 'split',
  )

  const isUnifiedMode = computed(() =>
    viewStore.viewMode === 'unified',
  )

  // The free world has no catalogue and no preset: the controls that read them are hidden
  const isFreeWorldMode = computed(() => isFreeWorld(atlasStore.selectedAtlasId, viewStore.viewMode))

  const viewState = computed<ViewState | null>(() => {
    const atlasConfig = atlasStore.currentAtlasConfig
    if (!atlasConfig)
      return null

    return {
      viewMode: viewStore.viewMode,
      atlasConfig,
      showProjectionSelector: viewStore.showProjectionSelector,
      showIndividualProjectionSelectors: viewStore.showIndividualProjectionSelectors,
    }
  })

  const viewOrchestration = {
    shouldShowRightSidebar: computed(() =>
      viewState.value ? ViewOrchestrationService.shouldShowRightSidebar(viewState.value) : false,
    ),
    shouldShowTerritorySelector: computed(() =>
      viewState.value ? ViewOrchestrationService.shouldShowTerritorySelector(viewState.value) : false,
    ),
    shouldShowTerritorySelection: computed(() =>
      viewState.value ? ViewOrchestrationService.shouldShowTerritorySelection(viewState.value) : false,
    ),
    isViewModeDisabled: computed(() =>
      viewState.value ? ViewOrchestrationService.isViewModeDisabled(viewState.value) : true,
    ),

    shouldShowCompositeRenderer: computed(() =>
      viewState.value ? ViewOrchestrationService.shouldShowCompositeRenderer(viewState.value) : false,
    ),
    shouldShowSplitView: computed(() =>
      viewState.value ? ViewOrchestrationService.shouldShowSplitView(viewState.value) : false,
    ),
    shouldShowUnifiedView: computed(() =>
      viewState.value ? ViewOrchestrationService.shouldShowUnifiedView(viewState.value) : false,
    ),

    shouldShowCompositionBordersToggle: computed(() =>
      viewState.value ? ViewOrchestrationService.shouldShowCompositionBordersToggle(viewState.value) : false,
    ),
    shouldShowScalePreservationToggle: computed(() =>
      viewState.value ? ViewOrchestrationService.shouldShowScalePreservationToggle(viewState.value) : false,
    ),
  }

  return {
    isCompositeCustomMode,
    isCompositeExistingMode,
    isSplitMode,
    isUnifiedMode,
    isFreeWorldMode,

    viewOrchestration,
  }
}
