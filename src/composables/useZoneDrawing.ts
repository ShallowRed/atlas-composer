import type { AtlasConfigError, GeoDataError, JsonFileError } from '@/core/types/errors'
import { computed, onMounted, shallowRef } from 'vue'
import { useTerritoryNames } from '@/composables/useTerritoryNames'
import { boxRects, zoneBox } from '@/core/zones'
import { renderDrawingMap } from '@/services/rendering/zone-drawing'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useViewStore } from '@/stores/view'

// Width of the world in the drawing, in units of its viewBox
const DRAWING_WIDTH = 960

// The world on which a zone is traced, with a named rectangle for each active entry that has a box
export function useZoneDrawing() {
  const compositionStore = useCompositionStore()
  const entriesStore = useCompositionEntriesStore()
  const geoDataStore = useGeoDataStore()
  const viewStore = useViewStore()
  const { territoryName } = useTerritoryNames()

  const world = shallowRef<GeoJSON.FeatureCollection | null>(null)
  const error = shallowRef<AtlasConfigError | JsonFileError | GeoDataError | null>(null)

  async function load() {
    error.value = null
    const result = await geoDataStore.worldCountries()
    if (result.ok) {
      world.value = result.value
    }
    else {
      error.value = result.error
    }
  }
  onMounted(load)

  const map = computed(() => world.value ? renderDrawingMap(world.value, DRAWING_WIDTH) : null)

  const entryRects = computed(() => {
    const drawing = map.value
    if (!drawing) {
      return []
    }
    return entriesStore.entries
      .filter(({ code, bounds }) => bounds && viewStore.activeTerritoryCodes.has(code))
      .flatMap(entry => boxRects(zoneBox(entry)!).map((box, index) => ({
        key: `${entry.code}-${index}`,
        name: territoryName(entry.code, entry.name),
        rect: drawing.boxRect(box),
      })))
  })

  const disabled = computed(() => compositionStore.zoneTracingDisabled)

  return {
    map,
    entryRects,
    error,
    isLoading: computed(() => !world.value && !error.value),
    disabled,
    retry: load,
  }
}
