<script setup lang="ts">
import type { GeoBounds } from '@atlas-composer/specification'
import type { DrawingOnScreen } from '@/composables/useZoneDrawing'
import type { TerritoryCode } from '@/types/branded'
import { useElementBounding, useEventListener } from '@vueuse/core'
import { computed, onUnmounted, ref, useId, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useErrorMessage } from '@/composables/useErrorMessage'
import { useZoneDrawing } from '@/composables/useZoneDrawing'
import { formatGeoBounds, isZoneLargeEnough, normalizeBox } from '@/core/zones'
import { useUIStore } from '@/stores/ui'
import { getTerritoryFillColor, getTerritoryStrokeColor } from '@/utils/color-utils'

type Point = [number, number]

interface DraftBox {
  from: Point
  to: Point
  startClient: Point
  currentClient: Point
}

const emit = defineEmits<{
  draw: [box: GeoBounds]
}>()

const { t, locale } = useI18n()
const { errorMessage } = useErrorMessage()
const uiStore = useUIStore()
const svg = useTemplateRef<SVGSVGElement>('svg')
const svgBox = useElementBounding(svg)
const controlBoxes = [useTemplateRef<HTMLElement>('tools'), useTemplateRef<HTMLElement>('zoomControls'), useTemplateRef<HTMLElement>('corner')].map(control => useElementBounding(control))
const hintId = useId()

const MIN_ZOOM = 1
const MAX_ZOOM = 200
const ZOOM_STEP = 2
// Share of the width of the map that an arrow moves the view by
const PAN_STEP = 0.1
const MIN_DRAG_FEEDBACK_PX = 4
const TOO_SMALL_FEEDBACK_MS = 2500
const SPACE_IGNORED_TARGETS = 'input, textarea, select, button, summary, [contenteditable]:not([contenteditable="false"])'

const tool = ref<'draw' | 'pan'>('draw')
const spacePanning = ref(false)
const middlePanning = ref(false)
const isPanning = ref(false)
const view = ref({ k: 1, x: 0, y: 0 })
const draft = ref<DraftBox | null>(null)
const tooSmallFeedback = ref(false)

const effectiveTool = computed<'draw' | 'pan'>(() => (tool.value === 'pan' || spacePanning.value || middlePanning.value) ? 'pan' : 'draw')

const cardinals = computed(() => ({
  north: t('zones.bounds.north'),
  south: t('zones.bounds.south'),
  east: t('zones.bounds.east'),
  west: t('zones.bounds.west'),
}))

// The part of the drawing in view and the controls laid over it, in units of the viewBox. Their boxes are read
// first, so that the names are placed again when one of them changes; the matrix of the screen is not reactive.
function drawingOnScreen(): DrawingOnScreen | null {
  const boxes = [svgBox, ...controlBoxes].map(({ left, top, right, bottom }) => [left.value, top.value, right.value, bottom.value])
  const matrix = svg.value?.getScreenCTM()?.inverse()
  if (!matrix) {
    return null
  }
  const [inView, ...controls] = boxes.map(([left, top, right, bottom]) => {
    const [x0, y0] = toViewBox(left!, top!, matrix)
    const [x1, y1] = toViewBox(right!, bottom!, matrix)
    return { left: x0, top: y0, right: x1, bottom: y1 }
  })
  return { inView: inView!, controls }
}

const { map, entryRects, nameFontSize, error, isLoading, disabled, retry } = useZoneDrawing(view, drawingOnScreen)

let panStart: { pointer: Point, x: number, y: number } | null = null
let tooSmallTimer: ReturnType<typeof setTimeout> | null = null
let hoveredEntryCode: TerritoryCode | null = null

const landFill = getTerritoryFillColor()
const landStroke = getTerritoryStrokeColor()

function clearTooSmallFeedback() {
  if (tooSmallTimer !== null) {
    clearTimeout(tooSmallTimer)
    tooSmallTimer = null
  }
  tooSmallFeedback.value = false
}

function showTooSmallFeedback() {
  clearTooSmallFeedback()
  tooSmallFeedback.value = true
  tooSmallTimer = setTimeout(() => {
    tooSmallTimer = null
    tooSmallFeedback.value = false
  }, TOO_SMALL_FEEDBACK_MS)
}

function clearHoveredEntry() {
  if (hoveredEntryCode) {
    uiStore.clearHoveredTerritory(hoveredEntryCode)
    hoveredEntryCode = null
  }
}

function resetTemporaryPan() {
  spacePanning.value = false
  middlePanning.value = false
  panStart = null
  isPanning.value = false
}

watch(tool, (next) => {
  if (next === 'pan') {
    spacePanning.value = false
  }
})

function isSpaceKey(event: KeyboardEvent): boolean {
  return event.code === 'Space' || event.key === ' '
}

function isSpaceIgnoredElement(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false
  }
  return Boolean(target.closest(SPACE_IGNORED_TARGETS)) || (target instanceof HTMLElement && target.isContentEditable)
}

function isSpaceIgnored(target: EventTarget | null): boolean {
  const source = target instanceof Element && target !== document.body && target !== document.documentElement
    ? target
    : document.activeElement
  return isSpaceIgnoredElement(source)
}

function toViewBox(x: number, y: number, matrix: DOMMatrix): Point {
  const point = new DOMPoint(x, y).matrixTransform(matrix)
  return [point.x, point.y]
}

// The point of the viewBox under the pointer
function viewBoxPoint(event: PointerEvent | WheelEvent): Point | null {
  const matrix = svg.value?.getScreenCTM()?.inverse()
  return matrix ? toViewBox(event.clientX, event.clientY, matrix) : null
}

// The pixel of the world before the zoom, under a point of the viewBox
function worldPoint([x, y]: Point): Point {
  return [(x - view.value.x) / view.value.k, (y - view.value.y) / view.value.k]
}

// Keeps some of the world in view
function clamped(k: number, x: number, y: number) {
  const drawing = map.value
  if (!drawing) {
    return { k, x, y }
  }
  const { width, height } = drawing
  return {
    k,
    x: Math.min(width / 2, Math.max(width / 2 - width * k, x)),
    y: Math.min(height / 2, Math.max(height / 2 - height * k, y)),
  }
}

function zoomAround([px, py]: Point, factor: number) {
  const { k, x, y } = view.value
  const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, k * factor))
  view.value = next === MIN_ZOOM ? { k: 1, x: 0, y: 0 } : clamped(next, px - (px - x) * next / k, py - (py - y) * next / k)
}

function zoomCenter(factor: number) {
  const drawing = map.value
  if (!drawing) {
    return
  }
  zoomAround([drawing.width / 2, drawing.height / 2], factor)
}

function onWheel(event: WheelEvent) {
  const point = viewBoxPoint(event)
  if (!point) {
    return
  }
  event.preventDefault()
  zoomAround(point, Math.exp(-event.deltaY * 0.002))
}

// The arrows move the view, + and - change the zoom, Escape cancels a draft
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && draft.value) {
    event.preventDefault()
    draft.value = null
    return
  }
  const drawing = map.value
  if (!drawing) {
    return
  }
  const step = drawing.width * PAN_STEP
  const moves: Record<string, Point> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }
  const move = moves[event.key]
  if (move) {
    event.preventDefault()
    view.value = clamped(view.value.k, view.value.x + move[0], view.value.y + move[1])
  }
  else if (event.key === '+' || event.key === '=') {
    event.preventDefault()
    zoomCenter(ZOOM_STEP)
  }
  else if (event.key === '-') {
    event.preventDefault()
    zoomCenter(1 / ZOOM_STEP)
  }
}

useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if (event.key === 'Escape' && draft.value) {
    event.preventDefault()
    draft.value = null
    return
  }
  if (
    tool.value === 'draw'
    && map.value
    && !draft.value
    && !event.ctrlKey
    && !event.metaKey
    && !event.altKey
    && isSpaceKey(event)
    && !isSpaceIgnored(event.target)
  ) {
    event.preventDefault()
    spacePanning.value = true
  }
})

useEventListener(window, 'keyup', (event: KeyboardEvent) => {
  if (spacePanning.value && isSpaceKey(event)) {
    spacePanning.value = false
  }
})

useEventListener(window, 'blur', resetTemporaryPan)

function onMouseDown(event: MouseEvent) {
  if (event.button === 1) {
    event.preventDefault()
  }
}

function onPointerDown(event: PointerEvent) {
  if (!map.value || !svg.value) {
    return
  }
  const isMiddleButton = event.button === 1
  if (event.button !== 0 && !isMiddleButton) {
    return
  }
  if (isMiddleButton && draft.value) {
    return
  }
  const point = viewBoxPoint(event)
  if (!point) {
    return
  }
  if (isMiddleButton) {
    event.preventDefault()
    middlePanning.value = true
  }
  svg.value.setPointerCapture?.(event.pointerId)
  clearHoveredEntry()
  if (isMiddleButton || effectiveTool.value === 'pan') {
    panStart = { pointer: point, x: view.value.x, y: view.value.y }
    isPanning.value = true
  }
  else if (!disabled.value) {
    clearTooSmallFeedback()
    const at = worldPoint(point)
    draft.value = {
      from: at,
      to: at,
      startClient: [event.clientX, event.clientY],
      currentClient: [event.clientX, event.clientY],
    }
  }
}

function onPointerMove(event: PointerEvent) {
  if (!panStart && !draft.value) {
    return
  }
  const point = viewBoxPoint(event)
  if (!point) {
    return
  }
  if (panStart) {
    view.value = clamped(view.value.k, panStart.x + point[0] - panStart.pointer[0], panStart.y + point[1] - panStart.pointer[1])
  }
  else if (draft.value) {
    draft.value = {
      ...draft.value,
      to: worldPoint(point),
      currentClient: [event.clientX, event.clientY],
    }
  }
}

function onPointerUp() {
  panStart = null
  isPanning.value = false
  middlePanning.value = false
  const current = draft.value
  const drawing = map.value
  draft.value = null
  if (current && drawing && !disabled.value) {
    const box = normalizeBox([drawing.invert(current.from), drawing.invert(current.to)])
    const dragDistance = Math.hypot(
      current.currentClient[0] - current.startClient[0],
      current.currentClient[1] - current.startClient[1],
    )
    if (isZoneLargeEnough(box)) {
      emit('draw', box)
    }
    else if (dragDistance >= MIN_DRAG_FEEDBACK_PX) {
      showTooSmallFeedback()
    }
  }
}

function onPointerCancel() {
  panStart = null
  isPanning.value = false
  middlePanning.value = false
  draft.value = null
}

function isHovered(code: TerritoryCode): boolean {
  return uiStore.hoveredTerritoryCode === code
}

function onEntryPointerEnter(code: TerritoryCode) {
  if (draft.value || isPanning.value) {
    return
  }
  hoveredEntryCode = code
  uiStore.setHoveredTerritory(code)
}

function onEntryPointerLeave(code: TerritoryCode) {
  if (hoveredEntryCode === code) {
    hoveredEntryCode = null
  }
  uiStore.clearHoveredTerritory(code)
}

onUnmounted(() => {
  clearTooSmallFeedback()
  uiStore.clearHoveredTerritory()
})

const draftRect = computed(() => {
  if (!draft.value) {
    return null
  }
  const [[x0, y0], [x1, y1]] = [draft.value.from, draft.value.to]
  return { x: Math.min(x0, x1), y: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) }
})

const draftBox = computed<GeoBounds | null>(() => {
  const current = draft.value
  const drawing = map.value
  if (!current || !drawing) {
    return null
  }
  if (current.from[0] === current.to[0] && current.from[1] === current.to[1]) {
    return null
  }
  return normalizeBox([drawing.invert(current.from), drawing.invert(current.to)])
})

const draftBoundsLabel = computed(() => draftBox.value
  ? formatGeoBounds(draftBox.value, locale.value, cardinals.value)
  : null)

const svgCursorClass = computed(() => {
  if (effectiveTool.value === 'pan') {
    return isPanning.value ? 'cursor-grabbing' : 'cursor-grab active:cursor-grabbing'
  }
  return disabled.value ? 'cursor-wait' : 'cursor-crosshair'
})

const zoomControlItems = computed(() => [
  { label: 'zoomIn', icon: 'ri-add-line', disabled: view.value.k >= MAX_ZOOM, action: () => zoomCenter(ZOOM_STEP) },
  { label: 'zoomOut', icon: 'ri-subtract-line', disabled: view.value.k <= MIN_ZOOM, action: () => zoomCenter(1 / ZOOM_STEP) },
  { label: 'reset', icon: 'ri-earth-line', disabled: view.value.k === MIN_ZOOM && view.value.x === 0 && view.value.y === 0, action: () => { view.value = { k: 1, x: 0, y: 0 } } },
])

const nameStrokeWidth = computed(() => 3 / view.value.k)

const transform = computed(() => `translate(${view.value.x},${view.value.y}) scale(${view.value.k})`)
</script>

<template>
  <div class="flex h-full min-h-0 flex-col gap-2">
    <div class="relative min-h-0 flex-1 overflow-hidden">
      <!-- The tools and the zoom come before the map in the order of the tab key -->
      <div
        v-if="map"
        ref="tools"
        class="tabs tabs-box tabs-sm absolute left-2 top-2 z-10 border-(length:--border) border-base-300 p-[calc(0.1875rem-var(--border))]"
        role="group"
        :aria-label="t('zones.drawing.tools')"
      >
        <button
          v-for="option in (['draw', 'pan'] as const)"
          :key="option"
          type="button"
          class="tab flex-nowrap whitespace-nowrap"
          :class="{ 'tab-active': tool === option }"
          :aria-pressed="tool === option"
          @click="tool = option"
        >
          <i
            :class="option === 'draw' ? 'ri-shape-line' : 'ri-hand'"
            aria-hidden="true"
          />
          {{ t(`zones.drawing.${option}`) }}
        </button>
      </div>

      <div
        v-if="map"
        ref="zoomControls"
        role="group"
        :aria-label="t('zones.drawing.zoomControls')"
        class="join join-vertical absolute right-2 top-2 z-10 rounded-field bg-base-100"
      >
        <button
          v-for="control in zoomControlItems"
          :key="control.label"
          type="button"
          class="btn btn-sm btn-square join-item"
          :aria-label="t(`zones.drawing.${control.label}`)"
          :title="t(`zones.drawing.${control.label}`)"
          :disabled="control.disabled"
          @click="control.action"
        >
          <i
            class="text-base"
            :class="control.icon"
            aria-hidden="true"
          />
        </button>
      </div>
      <div
        v-if="map && $slots.corner"
        ref="corner"
        class="absolute bottom-2 right-2 z-10 flex"
      >
        <slot name="corner" />
      </div>
      <p
        v-if="draftBoundsLabel"
        class="map-note bottom-2 left-2 right-2 z-10 w-fit py-0.5 text-base-content tabular-nums"
        data-draft-bounds
      >
        {{ draftBoundsLabel }}
      </p>
      <p
        v-else-if="tooSmallFeedback"
        class="map-note bottom-2 left-2 right-2 z-10 w-fit py-0.5"
        role="status"
      >
        <i
          class="ri-error-warning-line text-error"
          aria-hidden="true"
        />
        {{ t('zones.form.tooSmallError') }}
      </p>
      <div
        v-if="isLoading"
        class="skeleton absolute inset-0 rounded-none opacity-50"
        role="status"
        :aria-label="t('zones.drawing.loading')"
      />
      <div
        v-else-if="error"
        class="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center"
        role="alert"
      >
        <p class="text-sm">
          {{ errorMessage(error) }}
        </p>
        <button
          type="button"
          class="btn btn-sm"
          @click="retry"
        >
          {{ t('actions.retry') }}
        </button>
      </div>
      <svg
        v-else-if="map"
        ref="svg"
        class="block h-full w-full touch-none select-none focus:outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
        :class="svgCursorClass"
        :viewBox="`0 0 ${map.width} ${map.height}`"
        preserveAspectRatio="xMidYMid meet"
        role="application"
        tabindex="0"
        :aria-label="t('zones.drawing.label')"
        :aria-describedby="hintId"
        @wheel="onWheel"
        @keydown="onKeydown"
        @mousedown="onMouseDown"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerCancel"
      >
        <g :transform="transform">
          <path
            :d="map.outline"
            fill="none"
            class="stroke-base-300"
            vector-effect="non-scaling-stroke"
          />
          <path
            :d="map.graticule"
            fill="none"
            class="stroke-base-content/10"
            vector-effect="non-scaling-stroke"
          />
          <path
            :d="map.land"
            :fill="landFill"
            :stroke="landStroke"
            stroke-width="0.5"
            vector-effect="non-scaling-stroke"
          />
          <g
            v-for="{ key, code, name, rect, namePlace } in entryRects"
            :key="key"
            data-entry-rect
            :data-entry-code="code"
            :data-hovered="isHovered(code) || undefined"
            @pointerenter="onEntryPointerEnter(code)"
            @pointerleave="onEntryPointerLeave(code)"
          >
            <title>{{ name }}</title>
            <rect
              v-bind="rect"
              class="transition-colors"
              :class="isHovered(code) ? 'fill-primary/15 stroke-primary' : 'fill-base-content/5 stroke-base-content'"
              :stroke-width="isHovered(code) ? 2.5 : 1.5"
              vector-effect="non-scaling-stroke"
            />
            <text
              v-if="namePlace"
              :x="namePlace[0]"
              :y="namePlace[1]"
              :font-size="nameFontSize"
              :stroke-width="nameStrokeWidth"
              paint-order="stroke"
              stroke-linejoin="round"
              class="stroke-base-100 transition-colors"
              :class="isHovered(code) ? 'fill-primary font-semibold' : 'fill-base-content font-medium'"
            >{{ name }}</text>
          </g>
          <rect
            v-if="draftRect"
            v-bind="draftRect"
            class="pointer-events-none fill-base-content/10 stroke-base-content"
            stroke-dasharray="4 3"
            stroke-width="1.5"
            vector-effect="non-scaling-stroke"
          />
        </g>
      </svg>
    </div>
    <p
      :id="hintId"
      class="flex-none text-xs text-base-content/70"
    >
      {{ tool === 'draw' ? t('zones.drawing.hint') : t('zones.drawing.panHint') }}
    </p>
  </div>
</template>
