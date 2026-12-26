<script setup lang="ts">
import type { TerritoryOutline } from '@/core/measures'
import { computed } from 'vue'

const props = defineProps<{
  outline: TerritoryOutline
  // Its largest scale relative to the reference, undefined when the map leaves it out
  scale: number | undefined
}>()

const MARGIN = 1.12

const box = computed(() => {
  const [[x0, y0], [x1, y1]] = props.outline.extent
  const side = Math.max(x1 - x0, y1 - y0) * Math.max(1, props.scale ?? 1) * MARGIN
  return { viewBox: `${-side / 2} ${-side / 2} ${side} ${side}`, x: -(x0 + x1) / 2, y: -(y0 + y1) / 2 }
})
</script>

<template>
  <svg
    :viewBox="box.viewBox"
    class="block"
    aria-hidden="true"
  >
    <path
      v-if="scale !== undefined"
      :d="outline.path"
      :transform="`scale(${scale}) translate(${box.x} ${box.y})`"
      class="drawn"
    />
    <path
      :d="outline.path"
      :transform="`translate(${box.x} ${box.y})`"
      class="true-size"
    />
  </svg>
</template>

<style scoped>
.drawn {
  fill: color-mix(in srgb, var(--color-primary) 30%, var(--color-base-100));
  stroke: color-mix(in srgb, var(--color-primary) 30%, var(--color-base-100));
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}

.true-size {
  fill: none;
  stroke: var(--color-base-content);
  stroke-width: 1;
  stroke-linejoin: round;
  vector-effect: non-scaling-stroke;
}
</style>
