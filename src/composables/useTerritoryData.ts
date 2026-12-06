import { computed } from 'vue'
import { useTerritoryNames } from '@/composables/useTerritoryNames'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'

// The list of the panel, whose codes the composition store gives, with the name of each entry or territory
export function useTerritoryData() {
  const compositionStore = useCompositionStore()
  const entriesStore = useCompositionEntriesStore()
  const geoDataStore = useGeoDataStore()
  const { territoryName } = useTerritoryNames()

  const territories = computed(() => compositionStore.listedCodes.map((code) => {
    const fallback = entriesStore.entries.find(entry => entry.code === code)?.name
      ?? geoDataStore.filteredTerritories.find(territory => territory.code === code)?.name
      ?? code
    return { code, name: territoryName(code, fallback) }
  }))

  return { territories }
}
