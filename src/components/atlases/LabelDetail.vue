<script setup lang="ts">
import type { PlacedLabel } from '@/core/atlas-views/labels'
import { computed } from 'vue'

const props = defineProps<{ label: PlacedLabel }>()

const baseline = computed(() => props.label.y + 13 + 14 * props.label.lines.length)
</script>

<template>
  <g>
    <path
      v-if="label.bar"
      :d="`M${label.bar.left},${baseline - 7}v5H${label.bar.right}v-5`"
      class="bar"
    />
    <text
      v-if="label.detail"
      :x="label.bar?.textLeft ?? label.x"
      :y="baseline"
      :text-anchor="label.bar ? 'start' : label.anchor"
    >
      {{ label.detail }}
    </text>
  </g>
</template>

<style scoped>
.bar {
  fill: none;
  stroke: color-mix(in oklch, var(--color-base-content) 65%, var(--color-base-100));
  stroke-width: 1.2;
}

text {
  cursor: pointer;
  fill: color-mix(in oklab, var(--color-base-content) 72%, transparent);
  font-size: 12px;
  paint-order: stroke;
  stroke: var(--color-base-100);
  stroke-width: 3.5px;
  stroke-linejoin: round;
}
</style>
