<script setup lang="ts">
import type { CompositePreviewScene } from '@/core/frames'
import type { MapMeasures, TerritoryMeasure, TerritoryOutline } from '@/core/measures'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import CompositePreview from '@/components/examples/CompositePreview.vue'
import { useMeasureFormat } from '@/composables/useMeasureFormat'
import { distanceKm, presenceOf, scalesOf } from '@/core/measures'

const props = defineProps<{
  scene: CompositePreviewScene
  measures: MapMeasures
  label: string
  selected: TerritoryMeasure
  outlineOf: (code: string) => TerritoryOutline | undefined
  reference: TerritoryMeasure
  nameOf: (code: string) => string
}>()

const emit = defineEmits<{ select: [code: string] }>()
const { t } = useI18n()
const { formatScales, formatArea, formatShare, formatDistance } = useMeasureFormat()

const isReference = computed(() => props.selected.code === props.reference.code)

// A territory alone in a frame is chosen by this frame, the others by their own path
const territoryAlone = computed(() => {
  const gatheringFrames = new Set(props.measures.gathered.map(({ frameCode }) => frameCode))
  return new Map(props.measures.territories.flatMap(territory => territory.frames
    .filter(({ code }) => !gatheringFrames.has(code))
    .map(({ code }) => [code, territory] as const)))
})
const selectableCodes = computed(() => new Set(territoryAlone.value.keys()))
const selectedFrames = computed(() => [...territoryAlone.value].flatMap(([code, territory]) => territory.code === props.selected.code ? [code] : []))

// A territory drawn at about the scale of the reference would have its outline twice
const SAME_SCALE = 0.05

// The outline at the scale of the reference, over the frame of the territory, moved inside the map when it is larger than the frame
const outline = computed(() => props.outlineOf(props.selected.code))
const outlineTransform = computed(() => {
  const unit = props.reference.frames[0]?.pixelsPerKm
  const frame = props.selected.frames[0]
  if (!unit || !frame || !outline.value || Math.abs(frame.pixelsPerKm / unit - 1) < SAME_SCALE) {
    return null
  }
  const [[x0, y0], [x1, y1]] = outline.value.extent
  const place = (anchor: number, low: number, high: number, size: number) => (high - low) * unit >= size
    ? size / 2 - (low + high) / 2 * unit
    : Math.max(-low * unit, Math.min(size - high * unit, anchor))
  return `translate(${place(frame.anchor[0], x0, x1, props.measures.width)} ${place(frame.anchor[1], y0, y1, props.measures.height)}) scale(${unit})`
})

const facts = computed(() => {
  const { selected, reference } = props
  return [
    { label: t('atlasPage.measures.area'), value: formatArea(selected.areaKm2) },
    { label: t('atlasPage.measures.scale'), value: formatScales(scalesOf(selected, reference)) || t('atlasPage.measures.missing') },
    ...(presenceOf(selected.shownShare) === 'partial' ? [{ label: t('atlasPage.measures.shown'), value: formatShare(selected.shownShare) }] : []),
    ...(isReference.value ? [] : [{ label: t('atlasPage.measures.distance'), value: formatDistance(distanceKm(reference.centroid, selected.centroid)) }]),
    { label: t('atlasPage.measures.reference'), value: props.nameOf(reference.code) },
  ]
})
</script>

<template>
  <div class="chosen-land grid gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
    <div class="atlas-map min-w-0">
      <CompositePreview
        :scene="scene"
        :label="label"
        :selectable-codes="selectableCodes"
        :selected-codes="selectedFrames"
        @select="emit('select', territoryAlone.get($event)!.code)"
      >
        <template #frame="{ frame }">
          <path
            v-for="territory in measures.gathered.filter(({ frameCode }) => frame.codes.includes(frameCode))"
            :key="territory.code"
            :d="territory.path"
            class="gathered"
            :class="{ 'is-selected': selected.codes.includes(territory.code) }"
            @click="emit('select', territory.code)"
          >
            <title>{{ nameOf(territory.code) }}</title>
          </path>
        </template>
        <template #overlay>
          <svg
            v-if="outline && outlineTransform"
            :width="measures.width"
            :height="measures.height"
          >
            <path
              :d="outline.path"
              :transform="outlineTransform"
              class="true-outline"
            />
          </svg>
        </template>
      </CompositePreview>
    </div>

    <div class="flex flex-col gap-4">
      <div
        class="flex flex-col gap-3"
        aria-live="polite"
      >
        <h2 class="text-lg font-semibold">
          {{ nameOf(selected.code) }}
        </h2>
        <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
          <template
            v-for="fact in facts"
            :key="fact.label"
          >
            <dt class="text-base-content/70">
              {{ fact.label }}
            </dt>
            <dd class="text-right font-medium tabular-nums">
              {{ fact.value }}
            </dd>
          </template>
        </dl>
      </div>
      <ul
        v-if="outlineTransform"
        class="flex flex-col gap-1 text-xs text-base-content/80"
      >
        <li class="flex items-center gap-2">
          <span class="drawn size-3 shrink-0 rounded-full" />{{ t('atlasPage.measures.onMap') }}
        </li>
        <li class="flex items-center gap-2">
          <span class="size-3 shrink-0 rounded-full border-(length:--border) border-base-content" />{{ t('atlasPage.measures.atReferenceScale') }}
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.chosen-land {
  --selected-land: color-mix(in srgb, var(--color-primary) 30%, var(--color-base-100));
}

.atlas-map {
  container-type: inline-size;
}

.drawn {
  background: var(--selected-land);
}

.atlas-map :deep(.frame-selected .land),
.gathered.is-selected {
  fill: var(--selected-land);
}

.gathered {
  fill: transparent;
  cursor: pointer;
}

.gathered:not(.is-selected):hover {
  fill: color-mix(in srgb, var(--color-primary) 15%, transparent);
}

.true-outline {
  fill: none;
  stroke: var(--color-base-content);
  stroke-width: 1;
  stroke-linejoin: round;
  vector-effect: non-scaling-stroke;
  pointer-events: none;
}

/* On a phone the labels of the frames are too small to read: the name of the chosen territory is under the map */
@container (max-width: 32rem) {
  .atlas-map :deep(.frame-label) {
    display: none;
  }
}
</style>
