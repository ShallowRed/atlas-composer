import { computed } from 'vue'
import { isFreeWorld } from '@/core/atlases/utils'
import { useAtlasStore } from '@/stores/atlas'

export function useViewState() {
  const atlasStore = useAtlasStore()

  // The free world has no catalogue and no preset: the controls that read them are hidden
  const isFreeWorldMode = computed(() => isFreeWorld(atlasStore.selectedAtlasId))

  return {
    isFreeWorldMode,
  }
}
