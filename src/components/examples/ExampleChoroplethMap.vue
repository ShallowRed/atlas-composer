<script setup lang="ts">
import type { ExampleDefinition, ExampleFeature } from '@/core/examples'
import type { PresetId } from '@/types/branded'
import { computed, ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import ExampleFigure from '@/components/examples/ExampleFigure.vue'
import ExampleTooltip from '@/components/examples/ExampleTooltip.vue'
import ScaleRatioChart from '@/components/examples/ScaleRatioChart.vue'
import { useErrorMessage } from '@/composables/useErrorMessage'
import { useExampleMap } from '@/composables/useExampleMap'
import { useFigureTooltip } from '@/composables/useFigureTooltip'
import { useLocalizedName } from '@/composables/useLocalizedName'
import { useTabList } from '@/composables/useTabList'
import { findPresetById } from '@/core/atlases/registry'
import { colorOf, legendEntries } from '@/core/examples'

const props = defineProps<{ example: ExampleDefinition }>()

const { t, locale } = useI18n()
const { localize } = useLocalizedName()
const { errorMessage } = useErrorMessage()

const presetIds = computed<readonly PresetId[]>(() => props.example.presetIds ?? [props.example.presetId])
const hasMultiplePresets = computed(() => presetIds.value.length > 1)
const selectedPresetId = ref<PresetId>(props.example.presetId)

const { map, territoryNames, error, isLoading } = useExampleMap(props.example, selectedPresetId)
const { hovered, show, showOn, hide } = useFigureTooltip<ExampleFeature>()

function selectPreset(id: PresetId) {
  selectedPresetId.value = id
  hide()
}

const { tabId, panelId, onTabKeydown } = useTabList(
  useTemplateRef<HTMLButtonElement[]>('presetTabs'),
  presetIds,
  selectedPresetId,
  selectPreset,
)

const presetOptions = computed(() => presetIds.value.map((id) => {
  const preset = findPresetById(id)?.preset
  return {
    id,
    label: preset ? localize(preset.name) : id,
  }
}))

const numberFormat = computed(() => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }))

const legend = computed(() => legendEntries(props.example.thresholds, props.example.colors).map(({ color, from, to }) => {
  const format = (value: number) => numberFormat.value.format(value)
  const label = from === undefined
    ? `< ${format(to!)}`
    : to === undefined ? `≥ ${format(from)}` : `${format(from)}–${format(to)}`
  return { color, label }
}))

function fillOf(feature: ExampleFeature): string {
  return colorOf(feature.value, props.example.thresholds, props.example.colors)
}

function labelOf(feature: ExampleFeature): string {
  return feature.value === null
    ? feature.name
    : `${feature.name}, ${numberFormat.value.format(feature.value)} ${t(`examples.units.${props.example.unit}`)}`
}

function territoryName(code: string): string {
  const name = territoryNames.value.get(code)
  return name === undefined ? code : localize(name)
}
</script>

<template>
  <ExampleFigure
    :error-message="error ? errorMessage(error) : null"
    :loading="isLoading && !map"
  >
    <template
      v-if="hasMultiplePresets"
      #controls
    >
      <div
        role="tablist"
        :aria-label="t('examples.presetLabel')"
        class="tabs tabs-box tabs-sm max-w-full flex-nowrap overflow-x-auto self-start"
      >
        <button
          v-for="option in presetOptions"
          :id="tabId(option.id)"
          ref="presetTabs"
          :key="option.id"
          type="button"
          role="tab"
          class="tab whitespace-nowrap"
          :aria-selected="selectedPresetId === option.id"
          :aria-controls="panelId(option.id)"
          :tabindex="selectedPresetId === option.id ? 0 : -1"
          @click="selectPreset(option.id)"
          @keydown="onTabKeydown"
        >
          {{ option.label }}
        </button>
      </div>
    </template>

    <template #map>
      <div
        v-if="map"
        :id="hasMultiplePresets ? panelId(selectedPresetId) : undefined"
        :role="hasMultiplePresets ? 'tabpanel' : undefined"
        :aria-labelledby="hasMultiplePresets ? tabId(selectedPresetId) : undefined"
      >
        <svg
          :viewBox="`0 0 ${map.width} ${map.height}`"
          class="w-full h-auto"
          role="group"
          :aria-label="t(`examples.${example.id}.title`)"
        >
          <rect
            v-for="(frame, index) in map.frames"
            :key="index"
            :x="frame.x"
            :y="frame.y"
            :width="frame.width"
            :height="frame.height"
            class="frame"
          />
          <path
            v-for="territory in map.neutralTerritories"
            :key="territory.code"
            :d="territory.path"
            class="neutral"
          >
            <title>{{ territoryName(territory.code) }} · {{ t('examples.noData') }}</title>
          </path>
          <path
            v-for="(feature, index) in map.features"
            :key="index"
            :d="feature.path"
            :fill="fillOf(feature)"
            class="feature"
            tabindex="0"
            role="img"
            :aria-label="labelOf(feature)"
            @mousemove="show($event, feature)"
            @mouseleave="hide"
            @focus="showOn($event.currentTarget as Element, feature)"
            @blur="hide"
          />
          <path
            v-for="(d, level) in map.borders"
            :key="level"
            :d="d"
            class="border"
            :class="`border-${level}`"
          />
          <path
            v-if="hovered"
            :d="hovered.item.path"
            class="highlight"
          />
        </svg>
      </div>
    </template>

    <ExampleTooltip
      v-if="hovered"
      :x="hovered.x"
      :y="hovered.y"
    >
      <span class="font-medium">{{ hovered.item.name }}</span>
      <span v-if="hovered.item.value !== null">{{ numberFormat.format(hovered.item.value) }} {{ t(`examples.units.${example.unit}`) }}</span>
    </ExampleTooltip>

    <figcaption class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <span
        v-for="entry in legend"
        :key="entry.color"
        class="flex items-center gap-1.5"
      >
        <span
          class="inline-block h-3 w-4 rounded-xs"
          :style="{ backgroundColor: entry.color }"
        />
        {{ entry.label }}
      </span>
      <span
        v-if="map?.neutralTerritories?.length"
        class="flex items-center gap-1.5 text-base-content/75"
      >
        <span class="neutral-swatch inline-block h-3 w-4 rounded-xs" />
        {{ t('examples.noData') }}
      </span>
      <span class="text-base-content/70">{{ t(`examples.units.${example.unit}`) }}</span>
    </figcaption>

    <ScaleRatioChart
      v-if="map?.scaleRatios?.length && example.scaleRatioReferenceCode"
      :entries="map.scaleRatios"
      :reference-code="example.scaleRatioReferenceCode"
      :territory-names="territoryNames"
    />
  </ExampleFigure>
</template>

<style scoped>
.feature:focus {
  outline: none;
}

.neutral {
  fill: color-mix(in oklch, var(--color-base-content) 10%, var(--color-base-100));
  stroke: color-mix(in oklch, var(--color-base-content) 38%, var(--color-base-100));
  stroke-width: 0.6;
  stroke-linejoin: round;
  vector-effect: non-scaling-stroke;
}

.neutral-swatch {
  background-color: color-mix(in oklch, var(--color-base-content) 10%, var(--color-base-100));
  box-shadow: inset 0 0 0 1px color-mix(in oklch, var(--color-base-content) 30%, var(--color-base-100));
}

.border,
.highlight {
  fill: none;
  pointer-events: none;
  stroke-linejoin: round;
  vector-effect: non-scaling-stroke;
}

.border-inner {
  stroke: rgb(255 255 255 / 0.6);
  stroke-width: 0.5;
}

.border-group {
  stroke: white;
  stroke-width: 1.25;
}

.border-outline {
  stroke: color-mix(in oklch, var(--color-base-content) 55%, var(--color-base-100));
  stroke-width: 0.75;
}

.highlight {
  stroke: var(--color-base-content);
  stroke-width: 1.5;
}

.frame {
  fill: none;
  stroke: color-mix(in oklch, var(--color-base-content) 15%, var(--color-base-100));
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}
</style>
