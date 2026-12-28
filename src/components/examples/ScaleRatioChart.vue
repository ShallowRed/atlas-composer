<script setup lang="ts">
import type { I18nValue } from '#types'
import type { ScaleRatioEntry } from '@/core/examples'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLocalizedName } from '@/composables/useLocalizedName'

const props = defineProps<{
  entries: readonly ScaleRatioEntry[]
  territoryNames: ReadonlyMap<string, I18nValue>
}>()

const PLOT_WIDTH = 200
const PLOT_PAD = 6

const { t, locale } = useI18n()
const { localize } = useLocalizedName()

// The entries come largest first, and the smallest one is 1
const maxLog = computed(() => Math.max(1, Math.ceil(Math.log10(props.entries[0]?.ratio ?? 1) * 2) / 2))
const toX = (ratio: number) => PLOT_PAD + Math.log10(ratio) / maxLog.value * (PLOT_WIDTH - PLOT_PAD * 2)

const ticks = computed(() => Array.from({ length: Math.floor(maxLog.value) + 1 }, (_, exponent) => {
  const value = 10 ** exponent
  const x = toX(value)
  return { value, x, percent: (x / PLOT_WIDTH) * 100, label: formatRatio(value) }
}))

function territoryName(code: string): string {
  const name = props.territoryNames.get(code)
  return name === undefined ? code : localize(name)
}

function formatRatio(ratio: number): string {
  if (ratio === 1) {
    return '1×'
  }
  const maximumFractionDigits = ratio >= 10 ? 0 : 1
  return `${new Intl.NumberFormat(locale.value, { maximumFractionDigits }).format(ratio)}×`
}

const rows = computed(() => props.entries.map(({ code, ratio }) => ({
  code,
  name: territoryName(code),
  label: formatRatio(ratio),
  barWidth: Math.max(2, toX(ratio) - PLOT_PAD),
})))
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
        {{ t('examples.scaleRatio.subtitle') }}
      </p>
    </div>

    <div class="grid grid-cols-[minmax(0,0.9fr)_minmax(124px,1.35fr)] items-center gap-x-2 text-[10px] tabular-nums text-base-content/60 sm:grid-cols-[minmax(0,1fr)_minmax(140px,1.3fr)] sm:text-[11px]">
      <span aria-hidden="true" />
      <div class="relative h-4">
        <span
          v-for="tick in ticks"
          :key="tick.value"
          class="absolute top-0 -translate-x-1/2 whitespace-nowrap"
          :style="{ left: `${tick.percent}%` }"
        >{{ tick.label }}</span>
      </div>
    </div>

    <ul class="flex flex-col gap-1">
      <li
        v-for="row in rows"
        :key="row.code"
        class="grid grid-cols-[minmax(0,0.9fr)_minmax(124px,1.35fr)] items-center gap-x-2 text-xs sm:grid-cols-[minmax(0,1fr)_minmax(140px,1.3fr)]"
      >
        <span
          class="truncate text-base-content/80"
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
            class="axis-grid"
          />
          <rect
            :x="PLOT_PAD"
            y="3"
            :width="row.barWidth"
            height="8"
            class="bar"
          />
        </svg>
        <span
          class="sr-only"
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

.bar {
  fill: var(--color-primary);
}
</style>
