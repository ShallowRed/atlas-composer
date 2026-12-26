<script setup lang="ts">
import type { TerritoryCode } from '@/types/branded'
import { useResizeObserver } from '@vueuse/core'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Alert from '@/components/ui/primitives/Alert.vue'
import { useClipExtentEditor } from '@/composables/useClipExtentEditor'
import { useErrorMessage } from '@/composables/useErrorMessage'
import { useInsetTracing } from '@/composables/useInsetTracing'
import { useMapRender } from '@/composables/useMapRender'
import { useMapWatchers } from '@/composables/useMapWatchers'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import { useSliderState } from '@/composables/useSliderState'
import { useTerritoryCursor } from '@/composables/useTerritoryCursor'
import { TRANSITION_DURATION } from '@/config/transitions'
import { useGeoDataStore } from '@/stores/geoData'
import { useTelemetryStore } from '@/stores/telemetry'
import { useUIStore } from '@/stores/ui'
import { logger } from '@/utils/logger'

interface Props {
  editable?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  editable: true,
})

const debug = logger.vue.component

const geoDataStore = useGeoDataStore()
const telemetryStore = useTelemetryStore()
const uiStore = useUIStore()
const mapContainer = ref<HTMLElement>()
const isEditable = computed(() => props.editable)

const { size, renderSvg, applyOverlays, applyBasemap, dispose: disposeBasemap, basemapResult, basemapLoading } = useMapRender()
const { errorMessage } = useErrorMessage()
const { t } = useI18n()

const hasRendered = ref(false)
const error = ref<string | null>(null)
const isMounted = ref(false)
const isRendering = ref(false)
const pendingRender = ref(false)
let initialRenderTimer: ReturnType<typeof setTimeout> | null = null
let renderDebounceTimer: ReturnType<typeof setTimeout> | null = null

const cartographer = computed(() => geoDataStore.cartographer)

const { isTracing, startTracing, drawDraft } = useInsetTracing({ container: mapContainer, composite: () => cartographer.value?.customComposite })

// The frames take the pointer, except while the person traces an inset over them
const takesFrames = computed(() => isEditable.value && !isTracing.value)

const {
  isDragging: _isDragging,
  moveLabel,
  announcement,
  createBorderZoneOverlays,
  removeBorderZoneOverlays,
  territoryUnderPointer,
  moveBy,
  cleanup: cleanupTerritoryCursor,
} = useTerritoryCursor({ container: mapContainer, editable: takesFrames })

const {
  renderSelection,
  isDraggingCorner,
  dragCursor,
  cleanup: cleanupClipExtentEditor,
} = useClipExtentEditor({ container: mapContainer, size, moveLabel, editable: takesFrames })

const { isSliderActive } = useSliderState()

const { selectedTerritory, selectTerritory, clearSelection } = useSelectedTerritory()

const isInDragOperation = computed(() => _isDragging.value || isDraggingCorner.value || isSliderActive.value)

// The outlines hold the place of the territories until the basemap shows them
const hidesOutlines = computed(() => !uiStore.drawsOutlines && !basemapLoading.value && basemapResult.value?.ok === true)

const cursorStyle = computed(() => {
  if (!isEditable.value) {
    return undefined
  }
  if (isTracing.value) {
    return 'crosshair'
  }
  if (_isDragging.value) {
    return 'grabbing'
  }
  if (dragCursor.value) {
    return dragCursor.value
  }
  return 'default'
})

const mapRole = computed(() => {
  if (!isEditable.value) {
    return 'img'
  }
  return selectedTerritory.value ? 'application' : 'region'
})

const mapAriaLabel = computed(() => isEditable.value ? t('mapEditor.label') : t('steps.composition.title'))

const { cleanup: cleanupMapWatchers } = useMapWatchers({
  onCanvasDimensionsChange: debouncedRenderMap,
  onReferenceScaleChange: debouncedRenderMap,
  onDependenciesChange: debouncedRenderMap,
  onBasemapChange: redrawBasemap,
  onOverlaysChange: redrawOverlays,
})

useResizeObserver(mapContainer, () => {
  if (isEditable.value && selectedTerritory.value) {
    redrawSelection()
  }
})

onMounted(async () => {
  await nextTick()
  isMounted.value = true

  initialRenderTimer = setTimeout(async () => {
    initialRenderTimer = null
    await renderMap()
  }, TRANSITION_DURATION.renderDelay)
})

onUnmounted(() => {
  if (initialRenderTimer) {
    clearTimeout(initialRenderTimer)
    initialRenderTimer = null
  }
  if (renderDebounceTimer) {
    clearTimeout(renderDebounceTimer)
  }

  if (mapContainer.value) {
    mapContainer.value.innerHTML = ''
  }

  cleanupTerritoryCursor()
  cleanupClipExtentEditor()
  cleanupMapWatchers()
  disposeBasemap()
})

async function debouncedRenderMap() {
  if (geoDataStore.isReinitializing) {
    pendingRender.value = true
    return
  }

  if (renderDebounceTimer) {
    clearTimeout(renderDebounceTimer)
  }

  if (isRendering.value) {
    pendingRender.value = true
    return
  }

  if (isInDragOperation.value) {
    renderMap()
    return
  }

  renderDebounceTimer = setTimeout(() => {
    renderMap()
  }, 50)
}

// The territories stay; a render under way draws the basemap when it ends
function redrawBasemap() {
  const svg = mapContainer.value?.querySelector('svg')
  if (svg && !isRendering.value) {
    applyBasemap(svg)
  }
}

// The territories and basemap stay; a render under way draws the overlays when it ends
function redrawOverlays() {
  const svg = mapContainer.value?.querySelector('svg')
  if (svg && !isRendering.value) {
    applyOverlays(svg)
  }
}

async function renderMap() {
  if (!isMounted.value) {
    debug('Skipping render - not mounted yet')
    return
  }

  if (geoDataStore.isReinitializing) {
    debug('Skipping render - geoDataStore reinitializing')
    pendingRender.value = true
    return
  }

  if (isRendering.value) {
    debug('Skipping render - already rendering, will retry after')
    pendingRender.value = true
    return
  }

  if (!mapContainer.value || !cartographer.value) {
    debug('Skipping render - missing dependencies (container: %s, cartographer: %s)', !!mapContainer.value, !!cartographer.value)
    return
  }

  try {
    isRendering.value = true
    error.value = null

    const svg = await renderSvg()
    if (!svg || !mapContainer.value) {
      return
    }

    // The previous map stays on screen while the next one is built
    mapContainer.value.replaceChildren(svg)
    applyBasemap(svg)

    const customComposite = cartographer.value?.customComposite
    if (takesFrames.value && customComposite) {
      createBorderZoneOverlays(svg, customComposite)
    }
    else {
      removeBorderZoneOverlays(svg)
    }

    applyOverlays(svg)
    renderSelection(svg)
    drawDraft(svg)
    hasRendered.value = true
  }
  catch (err) {
    error.value = err instanceof Error ? err.message : 'Error rendering map'
    console.error('Error rendering map', err)
    telemetryStore.reportError(err)
  }
  finally {
    isRendering.value = false

    if (pendingRender.value) {
      debug('Pending render detected, scheduling another render')
      pendingRender.value = false
      nextTick(() => {
        debouncedRenderMap()
      })
    }
  }
}

function redrawSelection() {
  const svg = mapContainer.value?.querySelector('svg')
  if (svg) {
    renderSelection(svg)
  }
}

watch(selectedTerritory, redrawSelection)

watch(takesFrames, (editable) => {
  const svg = mapContainer.value?.querySelector('svg')
  if (!editable) {
    cleanupTerritoryCursor()
    cleanupClipExtentEditor()
    if (svg) {
      removeBorderZoneOverlays(svg)
      renderSelection(svg)
    }
    return
  }
  if (svg) {
    const customComposite = cartographer.value?.customComposite
    if (customComposite) {
      createBorderZoneOverlays(svg, customComposite)
    }
    renderSelection(svg)
  }
})

// The render of each move draws the position near the frame; at the end of a move, no render follows, and the label takes the size of the frame again
watch(moveLabel, (label) => {
  if (label === null) {
    redrawSelection()
  }
})

// Runs in the capture phase, before the gestures of the frames and of the handles
function selectTerritoryUnderPointer(event: PointerEvent) {
  if (!isEditable.value) {
    return
  }
  if (isTracing.value) {
    startTracing(event)
    return
  }
  const target = event.target as Element
  const territoryCode = territoryUnderPointer(event) ?? target.getAttribute?.('data-territory')
  // The ring of the focus stays for the keyboard
  mapContainer.value?.focus({ preventScroll: true, focusVisible: false } as FocusOptions)
  if (territoryCode) {
    selectTerritory(territoryCode)
  }
  else if (!target.closest?.('.selection-handle')) {
    clearSelection()
  }
}

const ARROW_MOVES: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

function handleKeydown(event: KeyboardEvent) {
  if (!isEditable.value || !selectedTerritory.value) {
    return
  }
  if (event.key === 'Escape') {
    clearSelection()
    return
  }
  const move = ARROW_MOVES[event.key]
  if (!move) {
    return
  }
  event.preventDefault()
  const distance = event.shiftKey ? 10 : 1
  moveBy(selectedTerritory.value.code as TerritoryCode, move[0] * distance, move[1] * distance)
}
</script>

<template>
  <div
    class="map-renderer map-renderer--fill relative h-full"
    :style="{ '--map-ratio': size.width / size.height }"
  >
    <!-- src/services/rendering/image-export-service.ts finds the map to export by the class map-plot -->
    <div
      ref="mapContainer"
      class="map-plot w-full"
      :class="{
        'map-plot--editable': isEditable,
        'map-ready': hasRendered && !error,
        'map-loading': !hasRendered || Boolean(error),
        'map-plot--without-outlines': hidesOutlines,
      }"
      :style="{
        display: 'flex',
        cursor: cursorStyle,
        touchAction: isEditable && (selectedTerritory || isTracing) ? 'none' : undefined,
      }"
      :tabindex="isEditable ? 0 : undefined"
      :role="mapRole"
      :aria-label="mapAriaLabel"
      @pointerdown.capture="selectTerritoryUnderPointer"
      @keydown="handleKeydown"
    />
    <div
      v-if="error"
      class="absolute inset-0 z-10 flex items-center justify-center p-4"
    >
      <Alert
        type="error"
        size="sm"
        class="max-w-md"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span>{{ error }}</span>
          <button
            type="button"
            class="btn btn-xs btn-ghost"
            @click="renderMap"
          >
            {{ t('actions.retry') }}
          </button>
        </div>
      </Alert>
    </div>
    <p
      class="sr-only"
      aria-live="polite"
      aria-atomic="true"
    >
      {{ announcement }}
    </p>
    <div class="map-frame">
      <p
        v-if="basemapLoading"
        class="map-note delayed-fade-in bottom-1 left-1 flex items-center gap-1.5 text-base-content/70"
        role="status"
      >
        <span
          class="loading loading-spinner loading-xs"
          aria-hidden="true"
        />
        {{ t('basemap.loading') }}
      </p>
      <p
        v-else-if="basemapResult && (!basemapResult.ok || basemapResult.value.missingTiles > 0)"
        class="map-note bottom-1 left-1"
        :role="basemapResult.ok ? 'status' : 'alert'"
      >
        <i
          v-if="!basemapResult.ok"
          class="ri-error-warning-line text-error"
          aria-hidden="true"
        />
        {{ basemapResult.ok ? t('basemap.missingTiles', { count: basemapResult.value.missingTiles }) : errorMessage(basemapResult.error) }}
      </p>
    </div>
  </div>
</template>

<style lang="css" scoped>
@reference '../styles.css';
.map-plot {
  @apply h-full w-full rounded-field flex-col items-center justify-center;
  padding: var(--plot-padding);
  transition: opacity var(--transition-fade) ease;
}

.map-plot > :deep(svg) {
  max-width: 100%;
  height: auto;
}

.map-renderer {
  --plot-padding: --spacing(0.5);
  @apply lg:[--plot-padding:--spacing(2)];
}

.map-frame {
  @apply pointer-events-none absolute;
  inset: var(--plot-padding);
}

/* A filling map is larger than its drawing on one axis, and the drawing is centered in it; below lg, it takes the proportions of its drawing, so that it fills its width */
.map-renderer--fill {
  container-type: size;
  @apply max-lg:h-auto max-lg:[aspect-ratio:var(--map-ratio)];
}

.map-renderer--fill .map-frame {
  inset: 0;
  margin: auto;
  width: min(100cqw - 2 * var(--plot-padding), (100cqh - 2 * var(--plot-padding)) * var(--map-ratio));
  height: min(100cqh - 2 * var(--plot-padding), (100cqw - 2 * var(--plot-padding)) / var(--map-ratio));
}

.map-renderer--fill .map-plot > :deep(svg) {
  width: 100%;
  height: 100%;
  min-height: 0;
}

/* The svg box is larger than its viewBox on one axis: hide what is drawn beyond the viewBox, except the selection */
.map-renderer--fill .map-plot > :deep(svg > :not(.map-selection)) {
  clip-path: view-box;
}

/* The handles on the edge of the canvas stay whole */
.map-plot--editable > :deep(svg) {
  overflow: visible;
}

.map-plot--without-outlines > :deep(svg g.borders) {
  visibility: hidden;
}

.map-plot--editable:focus {
  outline: none;
}

.map-plot--editable:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.map-loading {
  opacity: 0;
}

.map-ready {
  opacity: 1;
}
</style>
