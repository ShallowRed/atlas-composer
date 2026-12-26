<script setup lang="ts">
import type { TerritoryMeasure } from '@/core/measures'
import { useElementSize, useIntersectionObserver } from '@vueuse/core'
import { computed, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import Alert from '@/components/ui/primitives/Alert.vue'
import { useDistanceMap } from '@/composables/useDistanceMap'
import { useErrorMessage } from '@/composables/useErrorMessage'

const props = defineProps<{
  territories: readonly TerritoryMeasure[]
  reference: TerritoryMeasure
  selected: TerritoryMeasure | undefined
  nameOf: (code: string) => string
}>()

const emit = defineEmits<{ select: [code: string] }>()

const { t, locale } = useI18n()
const { errorMessage } = useErrorMessage()

// The labels keep their size on a phone: the map is drawn at the size of its place
const place = useTemplateRef('place')
const { width } = useElementSize(place)
const { map, places, error, load } = useDistanceMap(() => props.reference, () => props.territories, props.nameOf, () => Math.round(width.value))

const { stop } = useIntersectionObserver(place, ([entry]) => {
  if (entry?.isIntersecting) {
    stop()
    void load()
  }
}, { rootMargin: '400px' })

// The chosen territory is drawn over the others, so that its name can be read
const chosenLast = computed(() => [...places.value].sort((a, b) => Number(a.code === props.selected?.code) - Number(b.code === props.selected?.code)))

const middle = computed(() => (map.value?.side ?? 0) / 2)
const ringLabel = (km: number) => t('atlasPage.measures.distanceValue', { value: new Intl.NumberFormat(locale.value).format(km) })
</script>

<template>
  <div
    ref="place"
    class="w-full"
    :class="{ 'aspect-square': !error }"
  >
    <div
      v-if="error"
      class="flex flex-col items-start gap-3"
    >
      <Alert
        type="error"
        size="sm"
        role="alert"
      >
        {{ errorMessage(error) }}
      </Alert>
      <button
        type="button"
        class="btn btn-sm"
        @click="load"
      >
        {{ t('atlases.preview.retry') }}
      </button>
    </div>
    <svg
      v-else-if="map"
      :viewBox="`0 0 ${map.side} ${map.side}`"
      class="block w-full"
      role="img"
      :aria-label="t('atlasPage.comparison.mapLabel', { name: nameOf(reference.code) })"
    >
      <circle
        :cx="middle"
        :cy="middle"
        :r="map.radius"
        class="ocean"
      />
      <path
        :d="map.landPath"
        class="land"
      />
      <g
        v-for="ring in map.rings"
        :key="ring.km"
      >
        <circle
          :cx="middle"
          :cy="middle"
          :r="ring.radius"
          class="ring"
        />
        <text
          :x="middle"
          :y="middle + ring.radius - 4"
          text-anchor="middle"
          class="ring-label"
        >{{ ringLabel(ring.km) }}</text>
      </g>
      <line
        v-for="spot in places"
        :key="spot.code"
        :x1="middle"
        :y1="middle"
        :x2="spot.x"
        :y2="spot.y"
        class="spoke"
        :class="{ 'is-selected': spot.code === selected?.code }"
      />
      <g
        v-for="spot in chosenLast"
        :key="spot.code"
        class="place"
        @click="emit('select', spot.code)"
      >
        <title>{{ spot.text }}</title>
        <circle
          :cx="spot.x"
          :cy="spot.y"
          r="4"
          class="dot"
          :class="{ 'is-selected': spot.code === selected?.code }"
        />
        <text
          v-if="!spot.isCrowded || spot.code === selected?.code"
          :x="spot.labelX"
          :y="spot.labelY"
          :text-anchor="spot.labelAnchor"
          class="label"
          :class="{ 'is-selected': spot.code === selected?.code }"
        >{{ spot.text }}</text>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.ocean {
  fill: var(--color-base-200);
}

.land {
  fill: color-mix(in oklch, var(--color-base-content) 16%, var(--color-base-100));
}

.ring {
  fill: none;
  stroke: color-mix(in oklch, var(--color-base-content) 22%, transparent);
  stroke-dasharray: 2 3;
}

.ring-label {
  font-size: 10px;
  fill: color-mix(in oklch, var(--color-base-content) 70%, transparent);
  paint-order: stroke;
  stroke: var(--color-base-200);
  stroke-width: 3px;
}

.spoke {
  stroke: color-mix(in oklch, var(--color-base-content) 35%, transparent);
}

.spoke.is-selected {
  stroke: var(--color-primary);
  stroke-width: 2;
}

.place {
  cursor: pointer;
}

.dot {
  fill: var(--color-base-content);
  stroke: var(--color-base-100);
}

.dot.is-selected {
  fill: var(--color-primary);
}

.label {
  font-size: 12px;
  fill: var(--color-base-content);
  paint-order: stroke;
  stroke: color-mix(in oklch, var(--color-base-200) 88%, transparent);
  stroke-width: 3px;
  stroke-linejoin: round;
}

.label.is-selected {
  font-weight: 600;
  fill: var(--color-primary);
}
</style>
