import { computed, ref } from 'vue'
import { useTerritoryData } from '@/composables/useTerritoryData'

const selectedTerritoryCode = ref<string | null>(null)

export function useSelectedTerritory() {
  const { territories } = useTerritoryData()

  const selectedTerritory = computed(() => territories.value.find(({ code }) => code === selectedTerritoryCode.value) ?? null)

  const hasSelectedTerritory = computed(() => selectedTerritory.value !== null)

  function selectTerritory(territoryCode: string) {
    if (territories.value.some(({ code }) => code === territoryCode)) {
      selectedTerritoryCode.value = territoryCode
    }
  }

  function clearSelection() {
    selectedTerritoryCode.value = null
  }

  return { selectedTerritory, hasSelectedTerritory, selectTerritory, clearSelection }
}
