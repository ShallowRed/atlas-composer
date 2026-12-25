import type { TerritoryCode } from '@/types/branded'
import type { CompositionEntry, EntryProvider } from '@/types/territory'

import { defineStore } from 'pinia'
import { computed, markRaw, ref } from 'vue'
import { entryName, insertInCatalogueOrder } from '@/core/presets/composition-state'
import { isZoneCode } from '@/core/zones'
import { useAtlasStore } from '@/stores/atlas'

// The ordered entries of the custom composite. Only the actions of src/stores/composition.ts
// write them, so that each active code has an entry.
export const useCompositionEntriesStore = defineStore('compositionEntries', () => {
  const atlasStore = useAtlasStore()
  const entries = ref<CompositionEntry[]>([])
  // The zones that a layout of the registry gives, which loading the layout or resuming the saved composition gives back
  const layoutZoneCodes = ref<TerritoryCode[]>([])

  // fromLayout takes each zone of the entries as a zone of a layout; layoutZones gives the list of a saved composition
  function setEntries(next: readonly CompositionEntry[], { fromLayout = false, layoutZones }: { fromLayout?: boolean, layoutZones?: readonly TerritoryCode[] } = {}) {
    entries.value = next.map(entry => ({ ...entry }))
    layoutZoneCodes.value = layoutZones ? [...layoutZones] : fromLayout ? next.map(({ code }) => code).filter(isZoneCode) : []
  }

  function hasEntry(code: string): boolean {
    return entries.value.some(entry => entry.code === code)
  }

  // An existing entry keeps its name and its bounds
  function addEntry(entry: CompositionEntry, catalogueCodes: readonly string[]) {
    if (!hasEntry(entry.code)) {
      entries.value = insertInCatalogueOrder(entries.value, entry, catalogueCodes)
    }
  }

  function removeEntry(code: string) {
    entries.value = entries.value.filter(entry => entry.code !== code)
    layoutZoneCodes.value = layoutZoneCodes.value.filter(zone => zone !== code)
  }

  function renameEntry(code: string, name: CompositionEntry['name']) {
    entries.value = entries.value.map(entry => entry.code === code ? { ...entry, name } : entry)
    // The person loses a renamed zone when another layout opens, as a traced one
    layoutZoneCodes.value = layoutZoneCodes.value.filter(zone => zone !== code)
  }

  function clear() {
    entries.value = []
    layoutZoneCodes.value = []
  }

  const zoneCodes = computed(() => entries.value.map(({ code }) => code).filter(isZoneCode))
  // The zones traced or renamed by the person, which no layout gives back
  const tracedZoneCodes = computed(() => zoneCodes.value.filter(code => !layoutZoneCodes.value.includes(code)))

  // The entries with the translated name of the catalogue for a code that it declares, which the composite reads at each build
  const entryProvider: EntryProvider = markRaw({
    getEntries: () => entries.value.map(entry => ({ ...entry, name: entryName(entry.code, entry.name, atlasStore.territories) })),
  })

  return { entries, zoneCodes, layoutZoneCodes, tracedZoneCodes, hasEntry, setEntries, addEntry, removeEntry, renameEntry, clear, entryProvider }
})
