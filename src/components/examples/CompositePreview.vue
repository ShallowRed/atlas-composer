<script setup lang="ts">
import type { CompositePreviewFrame, CompositePreviewScene } from '@/core/frames'
import { computed, shallowRef, useId } from 'vue'

const props = defineProps<{
  scene: CompositePreviewScene
  label: string
  selectedCodes?: readonly string[]
  selectableCodes?: ReadonlySet<string>
  sampleMarker?: [number, number] | null
}>()

const emit = defineEmits<{
  select: [code: string]
}>()

const BORDER_STATES = ['', 'is-hovered', 'is-selected', 'is-focused'] as const

const clipPrefix = useId()

function showTitle(frame: CompositePreviewFrame): boolean {
  return frame.width >= 48 && frame.height >= 24
}

function showSubtitle(frame: CompositePreviewFrame): boolean {
  return frame.width >= 115 && frame.height >= 44
}

function fitText(text: string, frameWidth: number, charWidth: number): string {
  const maxChars = Math.max(4, Math.floor((frameWidth - 12) / charWidth))
  return text.length > maxChars ? `${text.slice(0, maxChars - 1).trimEnd()}…` : text
}

function selectableIn(frame: CompositePreviewFrame): string[] {
  const allowed = props.selectableCodes
  return allowed ? frame.codes.filter(code => allowed.has(code)) : []
}

function isInteractive(frame: CompositePreviewFrame): boolean {
  return selectableIn(frame).length > 0
}

function isSelected(frame: CompositePreviewFrame): boolean {
  return frame.codes.some(code => props.selectedCodes?.includes(code))
}

const hovered = shallowRef<CompositePreviewFrame | null>(null)
const focused = shallowRef<CompositePreviewFrame | null>(null)

function borderState(frame: CompositePreviewFrame): typeof BORDER_STATES[number] {
  if (focused.value === frame) {
    return 'is-focused'
  }
  return isSelected(frame) ? 'is-selected' : hovered.value === frame ? 'is-hovered' : ''
}

// Neighbors share an edge: their borders go above the background of every frame, and the active ones last
const borders = computed(() => props.scene.frames
  .map(frame => ({ frame, state: borderState(frame) }))
  .sort((a, b) => BORDER_STATES.indexOf(a.state) - BORDER_STATES.indexOf(b.state)))

function focusFrame(event: Event, frame: CompositePreviewFrame) {
  focused.value = (event.currentTarget as Element).matches(':focus-visible') ? frame : null
}

function selectFrame(frame: CompositePreviewFrame) {
  const codes = selectableIn(frame)
  if (codes.length === 0) {
    return
  }
  const currentIndex = codes.findIndex(code => props.selectedCodes?.includes(code))
  const next = currentIndex >= 0 && codes.length > 1
    ? codes[(currentIndex + 1) % codes.length]!
    : codes[0]!
  emit('select', next)
}
</script>

<template>
  <svg
    :viewBox="`0 0 ${scene.width} ${scene.height}`"
    class="page-map overflow-visible"
    :role="selectableCodes ? 'group' : 'img'"
    :aria-label="label"
  >
    <defs>
      <clipPath
        v-for="(frame, index) in scene.frames"
        :id="`${clipPrefix}-${index}`"
        :key="frame.codes.join(',')"
      >
        <rect
          :x="frame.x"
          :y="frame.y"
          :width="frame.width"
          :height="frame.height"
        />
      </clipPath>
    </defs>

    <g
      v-for="(frame, index) in scene.frames"
      :key="frame.codes.join(',')"
      :class="{
        'frame-interactive': isInteractive(frame),
        'frame-selected': isSelected(frame),
      }"
      :tabindex="isInteractive(frame) ? 0 : undefined"
      :role="isInteractive(frame) ? 'button' : undefined"
      :aria-pressed="isInteractive(frame) ? isSelected(frame) : undefined"
      :aria-label="isInteractive(frame) ? frame.title : undefined"
      @pointerenter="hovered = isInteractive(frame) ? frame : null"
      @pointerleave="hovered = null"
      @focus="focusFrame($event, frame)"
      @keyup="focusFrame($event, frame)"
      @blur="focused = null"
      @click="isInteractive(frame) && selectFrame(frame)"
      @keydown.enter.prevent="isInteractive(frame) && selectFrame(frame)"
      @keydown.space.prevent="isInteractive(frame) && selectFrame(frame)"
    >
      <title>{{ [frame.title, frame.subtitle].filter(Boolean).join(' · ') }}</title>
      <rect
        :x="frame.x"
        :y="frame.y"
        :width="frame.width"
        :height="frame.height"
        class="frame-bg"
      />
      <path
        v-if="frame.graticulePath"
        :d="frame.graticulePath"
        class="graticule"
      />
      <path
        v-if="frame.contoursPath"
        :d="frame.contoursPath"
        class="land"
      />
      <path
        v-if="frame.claimedPath"
        :d="frame.claimedPath"
        class="land claimed"
      />
      <slot
        name="frame"
        :frame="frame"
      />
      <path
        v-if="frame.antimeridianPath"
        :d="frame.antimeridianPath"
        class="antimeridian"
      />
      <g
        v-if="showTitle(frame)"
        :clip-path="`url(#${clipPrefix}-${index})`"
      >
        <text
          :x="frame.labelX"
          :y="frame.labelY"
          :text-anchor="frame.labelAnchor"
          class="frame-label"
        >
          <tspan class="frame-title">{{ fitText(frame.title, frame.width, 5.4) }}</tspan>
          <tspan
            v-if="showSubtitle(frame)"
            :x="frame.labelX"
            dy="11"
            class="frame-subtitle"
          >{{ fitText(frame.subtitle, frame.width, 4.7) }}</tspan>
        </text>
      </g>
    </g>

    <rect
      v-for="{ frame, state } in borders"
      :key="frame.codes.join(',')"
      :x="frame.x"
      :y="frame.y"
      :width="frame.width"
      :height="frame.height"
      class="map-frame"
      :class="state"
    />

    <slot name="overlay" />

    <g
      v-if="sampleMarker"
      class="sample-marker"
      aria-hidden="true"
    >
      <circle
        :cx="sampleMarker[0]"
        :cy="sampleMarker[1]"
        r="6"
        class="sample-halo"
      />
      <circle
        :cx="sampleMarker[0]"
        :cy="sampleMarker[1]"
        r="2.75"
        class="sample-dot"
      />
    </g>
  </svg>
</template>

<style scoped>
.frame-bg {
  fill: var(--color-base-100);
}

.frame-interactive {
  cursor: pointer;
}

.frame-interactive:not(.frame-selected):hover .frame-bg {
  fill: color-mix(in srgb, var(--color-primary) 5%, var(--color-base-100));
}

/* Chromium outlines a focused element of an svg after a click too: the border shows the focus */
.frame-interactive:focus {
  outline: none;
}

.frame-selected .frame-bg {
  fill: color-mix(in srgb, var(--color-primary) 7%, var(--color-base-100));
}

.map-frame.is-hovered {
  stroke: color-mix(in srgb, var(--color-primary) 55%, var(--color-base-100));
}

.map-frame.is-selected {
  stroke: var(--color-primary);
  stroke-width: 1.75;
}

.map-frame.is-focused {
  stroke: var(--color-primary);
  stroke-width: 3;
}

.graticule {
  fill: none;
  stroke: color-mix(in oklch, var(--color-base-content) 10%, var(--color-base-100));
  stroke-width: 0.5;
  vector-effect: non-scaling-stroke;
}

.land {
  fill: color-mix(in oklch, var(--color-base-content) 9%, var(--color-base-100));
  stroke: color-mix(in oklch, var(--color-base-content) 45%, var(--color-base-100));
  stroke-width: 0.6;
  stroke-linejoin: round;
  vector-effect: non-scaling-stroke;
}

.claimed {
  fill: color-mix(in oklch, var(--color-claimed) 20%, var(--color-base-100));
  stroke: var(--color-claimed);
}

.antimeridian {
  fill: none;
  stroke: var(--color-primary);
  stroke-dasharray: 4 3;
  stroke-width: 1;
  opacity: 0.65;
  vector-effect: non-scaling-stroke;
}

.frame-label {
  pointer-events: none;
  paint-order: stroke;
  stroke: color-mix(in oklch, var(--color-base-100) 92%, transparent);
  stroke-width: 3px;
  stroke-linejoin: round;
}

.frame-title {
  font-size: 9.5px;
  font-weight: 600;
  fill: color-mix(in oklch, var(--color-base-content) 85%, var(--color-base-100));
}

.frame-subtitle {
  font-size: 8.5px;
  font-weight: 400;
  fill: color-mix(in oklch, var(--color-base-content) 60%, var(--color-base-100));
}

.sample-marker {
  pointer-events: none;
}

.sample-halo {
  fill: color-mix(in oklch, var(--color-primary) 22%, transparent);
  stroke: var(--color-base-100);
  stroke-width: 1.25;
  vector-effect: non-scaling-stroke;
}

.sample-dot {
  fill: var(--color-primary);
  stroke: var(--color-base-100);
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}
</style>
