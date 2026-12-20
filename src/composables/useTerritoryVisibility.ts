import { computed } from 'vue'
import { useAppStore } from '@/stores/app'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'

export function useTerritoryVisibility() {
  const appStore = useAppStore()
  const atlasStore = useAtlasStore()
  const compositionStore = useCompositionStore()

  const shouldShowEmptyState = computed(() => {
    if (appStore.showSkeleton)
      return false
    if (!atlasStore.currentAtlasConfig)
      return true

    return compositionStore.listedEntries.length === 0
  })

  return {
    shouldShowEmptyState,
  }
}
