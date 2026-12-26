import { defineStore } from 'pinia'
import { computed, markRaw, ref, shallowRef } from 'vue'
import { DEPARTMENTS } from '@/core/atlases/departments'
import { loadDepartments } from '@/services/data/departments'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useUIStore } from '@/stores/ui'
import { useViewStore } from '@/stores/view'
import { createTerritoryCode } from '@/types/branded'

// The boundaries of the departments, a display preference outside the shared link and the exported configuration
export const useDepartmentsStore = defineStore('departments', () => {
  const atlasStore = useAtlasStore()
  const entriesStore = useCompositionEntriesStore()
  const viewStore = useViewStore()

  const isOn = ref(false)
  const boundaries = shallowRef<GeoJSON.MultiLineString | null>(null)

  const available = computed(() => atlasStore.selectedAtlasId === DEPARTMENTS.atlasId)
  const shown = computed(() => isOn.value)

  // The insets of a composition without entry for the territory can show it
  const isTerritoryDrawn = computed(() => entriesStore.hasEntry(DEPARTMENTS.territoryCode)
    ? viewStore.activeTerritoryCodes.has(createTerritoryCode(DEPARTMENTS.territoryCode))
    : entriesStore.zoneCodes.length > 0,
  )
  const drawn = computed(() => isOn.value && available.value && isTerritoryDrawn.value ? boundaries.value : null)

  let read: ReturnType<typeof loadDepartments> | null = null

  async function setShown(value: boolean) {
    isOn.value = value
    if (!value || boundaries.value) {
      return
    }
    read ??= loadDepartments()
    const result = await read
    read = null
    if (result.ok) {
      boundaries.value = markRaw(result.value)
    }
    else if (isOn.value) {
      isOn.value = false
      if (available.value) {
        useUIStore().showErrorToast(result.error, 5000)
      }
    }
  }

  return { available, shown, drawn, setShown }
})
