import { computed } from 'vue'
import { useAtlasList } from '@/composables/useAtlasList'
import { useAtlasStore } from '@/stores/atlas'

// The name of the open atlas with its flag, as the list of the atlases gives them; the free world is outside the list
export function useCurrentAtlas() {
  const { atlasList } = useAtlasList()
  const atlasStore = useAtlasStore()

  const currentAtlasName = computed(() => {
    const atlas = atlasList.value.flatMap(group => group.options).find(option => option.value === atlasStore.selectedAtlasId)
    return atlas ? `${atlas.icon} ${atlas.label}` : ''
  })

  return { currentAtlasName }
}
