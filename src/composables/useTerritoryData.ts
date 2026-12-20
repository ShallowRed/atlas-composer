import { computed } from 'vue'
import { useTerritoryNames } from '@/composables/useTerritoryNames'
import { useCompositionStore } from '@/stores/composition'

// The list of the panel, from the entries that the composition store lists, with the name of each entry
export function useTerritoryData() {
  const compositionStore = useCompositionStore()
  const { territoryName } = useTerritoryNames()

  const territories = computed(() => compositionStore.listedEntries.map(({ code, name }) => ({ code, name: territoryName(code, name) })))

  return { territories }
}
