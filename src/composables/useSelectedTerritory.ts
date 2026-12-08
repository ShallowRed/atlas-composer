import { computed, ref } from 'vue'
import { useTerritoryData } from '@/composables/useTerritoryData'
import { useViewState } from '@/composables/useViewState'

const selectedTerritoryCode = ref<string | null>(null)

export function useSelectedTerritory() {
  const { isCompositeCustomMode } = useViewState()
  const { territories } = useTerritoryData()

  const selectedTerritory = computed(() => isCompositeCustomMode.value
    ? territories.value.find(({ code }) => code === selectedTerritoryCode.value) ?? null
    : null)

  const hasSelectedTerritory = computed(() => selectedTerritory.value !== null)

  function selectTerritory(territoryCode: string) {
    if (isCompositeCustomMode.value && territories.value.some(({ code }) => code === territoryCode)) {
      selectedTerritoryCode.value = territoryCode
    }
  }

  function clearSelection() {
    selectedTerritoryCode.value = null
  }

  return { selectedTerritory, hasSelectedTerritory, selectTerritory, clearSelection }
}
