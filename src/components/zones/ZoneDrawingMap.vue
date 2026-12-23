<script setup lang="ts">
import type { GeoBounds } from '@atlas-composer/specification'
import type { DrawingOnScreen } from '@/composables/useZoneDrawing'
import { useElementBounding, useEventListener } from '@vueuse/core'
import { computed, ref, useId, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useErrorMessage } from '@/composables/useErrorMessage'
import { useZoneDrawing } from '@/composables/useZoneDrawing'
import { isZoneLargeEnough, normalizeBox } from '@/core/zones'
import { getTerritoryFillColor, getTerritoryStrokeColor } from '@/utils/color-utils'

type Point = [number, number]

const emit = defineEmits<{
  draw: [box: GeoBounds]
}>()

const { t } = useI18n()
const { errorMessage } = useErrorMessage()
const svg = useTemplateRef<SVGSVGElement>('svg')
const svgBox = useElementBounding(svg)
const controlBoxes = [useTemplateRef<HTMLElement>('tools'), useTemplateRef<HTMLElement>('zoomControls'), useTemplateRef<HTMLElement>('corner')].map(control => useElementBounding(control))
const hintId = useId()

const MIN_ZOOM = 1
const MAX_ZOOM = 200
const ZOOM_STEP = 2
// Share of the width of the map that an arrow moves the view by
const PAN_STEP = 0.1

const tool = ref<'draw' | 'pan'>('draw')
const view = ref({ k: 1, x: 0, y: 0 })
const draft = ref<{ from: Point, to: Point } | null>(null)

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

const landFill = getTerritoryFillColor()
const landStroke = getTerritoryStrokeColor()

function toViewBox(x: number, y: number, matrix: DOMMatrix): Point {
  const point = new DOMPoint(x, y).matrixTransform(matrix)
  return [point.x, point.y]
}

// The point of the viewBox under the pointer
function viewBoxPoint(event: PointerEvent | WheelEvent): Point {
  return toViewBox(event.clientX, event.clientY, svg.value!.getScreenCTM()!.inverse())
}

// The pixel of the world before the zoom, under a point of the viewBox
function worldPoint([x, y]: Point): Point {
  return [(x - view.value.x) / view.value.k, (y - view.value.y) / view.value.k]
}

// Keeps some of the world in view
function clamped(k: number, x: number, y: number) {
  const { width, height } = map.value!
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
  zoomAround([map.value!.width / 2, map.value!.height / 2], factor)
}

function onWheel(event: WheelEvent) {
  event.preventDefault()
  zoomAround(viewBoxPoint(event), Math.exp(-event.deltaY * 0.002))
}

// The arrows move the view, + and - change the zoom, Escape cancels a draft
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && draft.value) {
    event.preventDefault()
    draft.value = null
    return
  }
  const step = map.value!.width * PAN_STEP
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
  }
})

function onPointerDown(event: PointerEvent) {
  if (event.button !== 0) {
    return
  }
  svg.value!.setPointerCapture?.(event.pointerId)
  const point = viewBoxPoint(event)
  if (tool.value === 'pan') {
    panStart = { pointer: point, x: view.value.x, y: view.value.y }
  }
  else if (!disabled.value) {
    const at = worldPoint(point)
    draft.value = { from: at, to: at }
  }
}

function onPointerMove(event: PointerEvent) {
  const point = viewBoxPoint(event)
  if (panStart) {
    view.value = clamped(view.value.k, panStart.x + point[0] - panStart.pointer[0], panStart.y + point[1] - panStart.pointer[1])
  }
  else if (draft.value) {
    draft.value = { ...draft.value, to: worldPoint(point) }
  }
}

function onPointerUp() {
  panStart = null
  if (draft.value) {
    const box = normalizeBox([map.value!.invert(draft.value.from), map.value!.invert(draft.value.to)])
    draft.value = null
    if (isZoneLargeEnough(box) && !disabled.value) {
      emit('draw', box)
    }
  }
}

const draftRect = computed(() => {
  if (!draft.value) {
    return null
  }
  const [[x0, y0], [x1, y1]] = [draft.value.from, draft.value.to]
  return { x: Math.min(x0, x1), y: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) }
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
        :class="tool === 'pan' ? 'cursor-grab active:cursor-grabbing' : disabled ? 'cursor-wait' : 'cursor-crosshair'"
        :viewBox="`0 0 ${map.width} ${map.height}`"
        preserveAspectRatio="xMidYMid meet"
        role="application"
        tabindex="0"
        :aria-label="t('zones.drawing.label')"
        :aria-describedby="hintId"
        @wheel="onWheel"
        @keydown="onKeydown"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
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
            v-for="{ key, name, rect, namePlace } in entryRects"
            :key="key"
            data-entry-rect
          >
            <title>{{ name }}</title>
            <rect
              v-bind="rect"
              class="fill-base-content/5 stroke-base-content"
              stroke-width="1.5"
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
              class="fill-base-content stroke-base-100 font-medium"
            >{{ name }}</text>
          </g>
          <rect
            v-if="draftRect"
            v-bind="draftRect"
            class="fill-base-content/10 stroke-base-content"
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
