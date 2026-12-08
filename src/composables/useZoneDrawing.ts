import type { MaybeRefOrGetter } from 'vue'
import type { AtlasConfigError, GeoDataError, JsonFileError } from '@/core/types/errors'
import { computed, onMounted, shallowRef, toValue } from 'vue'
import { useTerritoryNames } from '@/composables/useTerritoryNames'
import { boxRects, zoneBox } from '@/core/zones'
import { NAME_FONT_SIZE, placeFrameNames, renderDrawingMap } from '@/services/rendering/zone-drawing'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useViewStore } from '@/stores/view'

// Width of the world in the drawing, in units of its viewBox
const DRAWING_WIDTH = 960

// The world on which a zone is traced, with a named rectangle for each active entry that has a box,
// and the place of each name at the zoom of the view
export function useZoneDrawing(zoom: MaybeRefOrGetter<number>) {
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

  const frames = computed(() => {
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

  // A pan replaces the view without changing its zoom: the names keep their places
  const scale = computed(() => toValue(zoom))

  const entryRects = computed(() => {
    const places = placeFrameNames(frames.value, scale.value, map.value ?? { width: 0, height: 0 })
    return frames.value.map(frame => ({ ...frame, namePlace: places.get(frame.key) ?? null }))
  })

  const disabled = computed(() => compositionStore.zoneTracingDisabled)

  return {
    map,
    entryRects,
    nameFontSize: computed(() => NAME_FONT_SIZE / scale.value),
    error,
    isLoading: computed(() => !world.value && !error.value),
    disabled,
    retry: load,
  }
}
