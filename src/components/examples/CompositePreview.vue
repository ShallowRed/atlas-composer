<script setup lang="ts">
import type { CompositePreviewFrame, CompositePreviewScene } from '@/core/frames'
import { useId } from 'vue'

defineProps<{
  scene: CompositePreviewScene
  label: string
}>()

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
</script>

<template>
  <svg
    :viewBox="`0 0 ${scene.width} ${scene.height}`"
    class="block w-full h-auto"
    role="img"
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
    >
      <title>{{ frame.title }} · {{ frame.subtitle }}</title>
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
        v-if="frame.antimeridianPath"
        :d="frame.antimeridianPath"
        class="antimeridian"
      />
      <rect
        :x="frame.x"
        :y="frame.y"
        :width="frame.width"
        :height="frame.height"
        class="frame-border"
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
  </svg>
</template>

<style scoped>
.frame-bg {
  fill: var(--color-base-100);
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

.antimeridian {
  fill: none;
  stroke: var(--color-primary);
  stroke-dasharray: 4 3;
  stroke-width: 1;
  opacity: 0.65;
  vector-effect: non-scaling-stroke;
}

.frame-border {
  fill: none;
  stroke: color-mix(in oklch, var(--color-base-content) 22%, var(--color-base-100));
  stroke-width: 0.85;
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
</style>
