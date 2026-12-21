<script setup lang="ts">
import type { I18nValue } from '#types'
import type { ScaleRatioEntry } from '@/core/examples'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLocalizedName } from '@/composables/useLocalizedName'

const props = defineProps<{
  entries: readonly ScaleRatioEntry[]
  referenceCode: string
  territoryNames: ReadonlyMap<string, I18nValue>
}>()

const PLOT_WIDTH = 200
const PLOT_PAD = 6
const MIN_LOG_FLOOR = -2.5
const MAX_LOG_CEIL = 1.6

const { t, locale } = useI18n()
const { localize } = useLocalizedName()

const domain = computed(() => {
  const logs = props.entries.map(entry => Math.log10(entry.ratio))
  const minLog = logs.length > 0 ? Math.min(MIN_LOG_FLOOR, Math.floor(Math.min(...logs) * 2) / 2) : MIN_LOG_FLOOR
  const maxLog = logs.length > 0 ? Math.max(MAX_LOG_CEIL, Math.ceil(Math.max(...logs) * 2) / 2) : MAX_LOG_CEIL
  return { minLog, maxLog }
})

function toX(ratio: number): number {
  const { minLog, maxLog } = domain.value
  const span = maxLog - minLog || 1
  const clamped = Math.max(minLog, Math.min(maxLog, Math.log10(ratio)))
  return PLOT_PAD + ((clamped - minLog) / span) * (PLOT_WIDTH - PLOT_PAD * 2)
}

const referenceX = computed(() => toX(1))

const ticks = computed(() => {
  const { minLog, maxLog } = domain.value
  const items: Array<{ value: number, x: number, percent: number, label: string, isReference: boolean }> = []
  for (let exp = Math.ceil(minLog); exp <= Math.floor(maxLog); exp++) {
    const value = 10 ** exp
    const x = toX(value)
    items.push({
      value,
      x,
      percent: (x / PLOT_WIDTH) * 100,
      label: formatRatio(value),
      isReference: exp === 0,
    })
  }
  return items
})

function territoryName(code: string): string {
  const name = props.territoryNames.get(code)
  return name === undefined ? code : localize(name)
}

function formatRatio(ratio: number): string {
  if (ratio === 1) {
    return '1×'
  }
  const maximumFractionDigits = ratio >= 10 ? 1 : ratio >= 0.1 ? 2 : 3
  return `${new Intl.NumberFormat(locale.value, { maximumFractionDigits }).format(ratio)}×`
}

const referenceName = computed(() => territoryName(props.referenceCode))

const rows = computed(() => props.entries.map((entry) => {
  const x = toX(entry.ratio)
  const refX = referenceX.value
  const isReference = entry.code === props.referenceCode
  const isEnlarged = entry.ratio > 1
  const barWidth = Math.max(2, Math.abs(x - refX))
  const barX = entry.ratio < 1 ? refX - barWidth : refX
  return {
    code: entry.code,
    name: territoryName(entry.code),
    label: formatRatio(entry.ratio),
    isReference,
    isEnlarged,
    barX: isReference ? refX - 1.5 : barX,
    barWidth: isReference ? 3 : barWidth,
  }
}))
</script>

<template>
  <div
    class="flex flex-col gap-2 rounded-box bg-base-200 p-3"
    role="region"
    :aria-label="t('examples.scaleRatio.ariaLabel')"
  >
    <div class="flex flex-col gap-0.5">
      <h3 class="text-xs font-semibold text-base-content">
        {{ t('examples.scaleRatio.title') }}
      </h3>
      <p class="text-xs text-base-content/70">
        {{ t('examples.scaleRatio.subtitle', { reference: referenceName }) }}
      </p>
    </div>

    <div class="grid grid-cols-[minmax(0,0.9fr)_minmax(124px,1.35fr)_3.25rem] items-center gap-x-2 text-[10px] tabular-nums text-base-content/60 sm:grid-cols-[minmax(0,1fr)_minmax(140px,1.3fr)_3.75rem] sm:text-[11px]">
      <span aria-hidden="true" />
      <div class="relative h-4">
        <span
          v-for="tick in ticks"
          :key="tick.value"
          class="absolute top-0 -translate-x-1/2 whitespace-nowrap"
          :class="{ 'font-semibold text-base-content/80': tick.isReference }"
          :style="{ left: `${tick.percent}%` }"
        >{{ tick.label }}</span>
      </div>
      <span aria-hidden="true" />
    </div>

    <ul class="flex flex-col gap-1">
      <li
        v-for="row in rows"
        :key="row.code"
        class="grid grid-cols-[minmax(0,0.9fr)_minmax(124px,1.35fr)_3.25rem] items-center gap-x-2 text-xs sm:grid-cols-[minmax(0,1fr)_minmax(140px,1.3fr)_3.75rem]"
      >
        <span
          class="truncate"
          :class="row.isReference ? 'font-medium text-base-content' : 'text-base-content/80'"
          :title="row.name"
        >{{ row.name }}</span>
        <svg
          :viewBox="`0 0 ${PLOT_WIDTH} 14`"
          preserveAspectRatio="none"
          class="block h-3.5 w-full"
          aria-hidden="true"
        >
          <line
            v-for="tick in ticks"
            :key="tick.value"
            :x1="tick.x"
            y1="0"
            :x2="tick.x"
            y2="14"
            :class="tick.isReference ? 'axis-ref' : 'axis-grid'"
          />
          <rect
            :x="row.barX"
            :y="row.isReference ? 2 : 3"
            :width="row.barWidth"
            :height="row.isReference ? 10 : 8"
            :class="row.isReference ? 'bar-ref' : row.isEnlarged ? 'bar-enlarged' : 'bar-reduced'"
          />
        </svg>
        <span
          class="text-right tabular-nums"
          :class="row.isReference ? 'font-medium text-base-content' : 'text-base-content/75'"
        >{{ row.label }}</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.axis-grid {
  stroke: color-mix(in oklch, var(--color-base-content) 12%, transparent);
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}

.axis-ref {
  stroke: color-mix(in oklch, var(--color-base-content) 38%, transparent);
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}

.bar-enlarged {
  fill: var(--color-primary);
}

.bar-reduced {
  fill: color-mix(in oklch, var(--color-base-content) 45%, var(--color-base-100));
}

.bar-ref {
  fill: var(--color-base-content);
}
</style>
