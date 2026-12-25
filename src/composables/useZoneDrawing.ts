import type { MaybeRefOrGetter } from 'vue'
import type { CanvasRect } from '@/core/positioning'
import type { AtlasConfigError, GeoDataError, JsonFileError } from '@/core/types/errors'
import { computed, onMounted, shallowRef, toValue, watch } from 'vue'
import { useTerritoryNames } from '@/composables/useTerritoryNames'
import { boxRects, zoneBox } from '@/core/zones'
import { NAME_FONT_SIZE, placeFrameNames, renderDrawingMap } from '@/services/rendering/zone-drawing'
import { useBordersStore } from '@/stores/borders'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useViewStore } from '@/stores/view'

// Width of the world in the drawing, in units of its viewBox
const DRAWING_WIDTH = 960

// The zoom and the translation of the drawing, in units of its viewBox
export interface DrawingView { k: number, x: number, y: number }

// The part of the drawing that the screen shows and the controls laid over it, in units of the viewBox
export interface DrawingOnScreen { inView: CanvasRect, controls: CanvasRect[] }

// The world on which a zone is traced, with a named rectangle for each active entry that has a box,
// and the place of each name in the view, clear of the controls
export function useZoneDrawing(view: MaybeRefOrGetter<DrawingView>, onScreen: () => DrawingOnScreen | null) {
  const bordersStore = useBordersStore()
  const compositionStore = useCompositionStore()
  const entriesStore = useCompositionEntriesStore()
  const geoDataStore = useGeoDataStore()
  const viewStore = useViewStore()
  const { territoryName } = useTerritoryNames()

  const world = shallowRef<GeoJSON.FeatureCollection | null>(null)
  const error = shallowRef<AtlasConfigError | JsonFileError | GeoDataError | null>(null)

  async function load() {
    error.value = null
    const { rule } = bordersStore
    const result = await geoDataStore.worldCountries(rule)
    if (rule !== bordersStore.rule) {
      return
    }
    if (result.ok) {
      world.value = result.value
    }
    else {
      error.value = result.error
    }
  }
  onMounted(load)
  // The map stays in place until the countries of the new rule replace it
  watch(() => bordersStore.rule, load)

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
        code: entry.code,
        name: territoryName(entry.code, entry.name),
        rect: drawing.boxRect(box),
      })))
  })

  const scale = computed(() => toValue(view).k)

  // A rectangle of the viewBox in the units of the world before the zoom
  function worldRect({ left, top, right, bottom }: CanvasRect): CanvasRect {
    const { k, x, y } = toValue(view)
    return { left: (left - x) / k, top: (top - y) / k, right: (right - x) / k, bottom: (bottom - y) / k }
  }

  const entryRects = computed(() => {
    const { width, height } = map.value ?? { width: 0, height: 0 }
    const screen = onScreen() ?? { inView: { left: 0, top: 0, right: width, bottom: height }, controls: [] }
    const inView = worldRect(screen.inView)
    const area = { left: Math.max(inView.left, 0), top: Math.max(inView.top, 0), right: Math.min(inView.right, width), bottom: Math.min(inView.bottom, height) }
    const places = placeFrameNames(frames.value, scale.value, area, screen.controls.map(worldRect))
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
