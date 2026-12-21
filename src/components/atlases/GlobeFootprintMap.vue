<script setup lang="ts">
import type { GlobeFootprintScene } from '@/core/frames'

defineProps<{
  scene: GlobeFootprintScene
  label: string
}>()
</script>

<template>
  <svg
    :viewBox="`0 0 ${scene.width} ${scene.height}`"
    class="block w-full h-auto"
    role="img"
    :aria-label="label"
  >
    <path
      v-if="scene.spherePath"
      :d="scene.spherePath"
      class="ocean"
    />
    <rect
      v-else
      x="0"
      y="0"
      :width="scene.width"
      :height="scene.height"
      class="ocean-rect"
    />
    <path
      v-if="scene.graticulePath"
      :d="scene.graticulePath"
      class="graticule"
    />
    <path
      v-if="scene.worldPath"
      :d="scene.worldPath"
      class="world"
    />
    <path
      v-if="scene.antimeridianPath"
      :d="scene.antimeridianPath"
      class="antimeridian"
    />
    <g
      v-for="box in scene.boxes"
      :key="box.codes.join(',')"
    >
      <title>{{ box.label }}</title>
      <path
        :d="box.path"
        class="footprint-box"
      />
      <text
        v-if="box.showLabel"
        :x="box.labelX"
        :y="box.labelY"
        :text-anchor="box.labelAnchor"
        class="box-label"
      >
        {{ box.label }}
      </text>
    </g>
  </svg>
</template>

<style scoped>
.ocean {
  fill: color-mix(in oklch, var(--color-base-200) 60%, var(--color-base-100));
  stroke: color-mix(in oklch, var(--color-base-content) 18%, var(--color-base-100));
  stroke-width: 0.85;
  vector-effect: non-scaling-stroke;
}

.ocean-rect {
  fill: color-mix(in oklch, var(--color-base-200) 55%, var(--color-base-100));
}

.graticule {
  fill: none;
  stroke: color-mix(in oklch, var(--color-base-content) 10%, var(--color-base-100));
  stroke-width: 0.5;
  vector-effect: non-scaling-stroke;
}

.world {
  fill: color-mix(in oklch, var(--color-base-content) 12%, var(--color-base-100));
  stroke: color-mix(in oklch, var(--color-base-content) 26%, var(--color-base-100));
  stroke-width: 0.5;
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

.footprint-box {
  fill: color-mix(in oklch, var(--color-primary) 14%, transparent);
  stroke: var(--color-primary);
  stroke-width: 1.5;
  stroke-linejoin: round;
  vector-effect: non-scaling-stroke;
}

.box-label {
  font-size: 9.5px;
  font-weight: 600;
  fill: color-mix(in oklch, var(--color-base-content) 88%, var(--color-base-100));
  pointer-events: none;
  paint-order: stroke;
  stroke: color-mix(in oklch, var(--color-base-100) 92%, transparent);
  stroke-width: 3px;
  stroke-linejoin: round;
}
</style>
