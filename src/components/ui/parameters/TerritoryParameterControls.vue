<script setup lang="ts">
import type { PositionParameter } from '@/core/positioning'
import type { ProjectionFamilyType } from '@/core/projections/types'
import type { TerritoryParameterKey } from '@/stores/composition'
import type { TerritoryCode } from '@/types/branded'
import type {
  ProjectionParameters,
} from '@/types/projection-parameters'

import { computed, ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import NumberField from '@/components/ui/parameters/NumberField.vue'
import ParallelsControl from '@/components/ui/parameters/ParallelsControl.vue'
import ParameterInput from '@/components/ui/parameters/ParameterInput.vue'

import ParameterValidationFeedback from '@/components/ui/parameters/ParameterValidationFeedback.vue'
import Alert from '@/components/ui/primitives/Alert.vue'
import { useTabList } from '@/composables/useTabList'
import { formatValue, latitudeBandOf, parameterRegistry } from '@/core/parameters'
import { getDerivedParallels, getDisplayedCenter, getDisplayedRotate, getPositionParameter, holdsLatitudeInCenter, isPlacedUpright, updatePositioningAxis } from '@/core/positioning'
import { isZoneCode, zoneBox } from '@/core/zones'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useParameterStore } from '@/stores/parameters'

interface Props {
  territoryCode: TerritoryCode
  projectionFamily: ProjectionFamilyType
}

const props = defineProps<Props>()

const { t, locale } = useI18n()
const atlasStore = useAtlasStore()
const compositionStore = useCompositionStore()
const entriesStore = useCompositionEntriesStore()
const parameterStore = useParameterStore()

const parameterConstraints = computed(() => {
  return parameterStore.getParameterConstraints(props.projectionFamily)
})

const controlsOf = (key: keyof ProjectionParameters) => parameterStore.getAxisControls(props.projectionFamily, key)

const rotateControls = computed(() => controlsOf('rotate'))
const centerControls = computed(() => controlsOf('center'))
const parallelsControls = computed(() => controlsOf('parallels'))
const translateOffsetControls = computed(() => controlsOf('translateOffset'))
const pixelClipExtentControls = computed(() => controlsOf('pixelClipExtent'))
const scaleMultiplierControl = computed(() => controlsOf('scaleMultiplier')?.[0])
const clipAngleControl = computed(() => controlsOf('clipAngle')?.[0])
const precisionControl = computed(() => controlsOf('precision')?.[0])

const effectiveParameters = computed(() => {
  return parameterStore.getEffectiveParameters(props.territoryCode)
})

const parallels = computed(() => effectiveParameters.value.parallels ?? getDerivedParallels(effectiveParameters.value) ?? parameterRegistry.getDefaultValue('parallels'))

const translateOffset = computed(() => effectiveParameters.value.translateOffset ?? parameterRegistry.getDefaultValue('translateOffset'))

const rotate = computed(() => getDisplayedRotate(effectiveParameters.value))

const center = computed(() => getDisplayedCenter(effectiveParameters.value))

const validationIssues = computed(() => {
  return parameterStore.validateTerritoryParameters(props.territoryCode, props.projectionFamily)
})

const relevantParameters = computed(() => {
  return Object.entries(parameterConstraints.value.constraints)
    .filter(([, constraint]: [string, any]) => constraint.relevant)
    .map(([key]) => key as keyof ProjectionParameters)
})

const pixelClipExtentArray = computed(() => {
  return effectiveParameters.value.pixelClipExtent ?? parameterRegistry.getDefaultValue('pixelClipExtent')
})

// The catalogue gives the band of a territory, and the box of its entry the band of a traced zone, which the catalogue ignores
const band = computed(() => {
  if (!isZoneCode(props.territoryCode)) {
    return atlasStore.latitudeBand(props.territoryCode)
  }
  const entry = entriesStore.entries.find(({ code }) => code === props.territoryCode)
  const box = entry && zoneBox(entry)
  return box ? latitudeBandOf(box) : null
})

const offsetAxes = computed(() => [
  { prefix: 'X', label: t('projectionParams.translateX') },
  { prefix: 'Y', label: t('projectionParams.translateY') },
])

function updateTranslateOffset(index: number, value: number) {
  const updated = [...translateOffset.value] as [number, number]
  updated[index] = value
  handleParameterChange('translateOffset', updated)
}

// Each edge of the frame stops at least 1 px from the opposite edge so the frame cannot collapse to zero
const MIN_FRAME_SIZE = 1

const frameEdges = computed(() => {
  const [left, top, right, bottom] = pixelClipExtentArray.value
  const minBound = pixelClipExtentControls.value?.[0]?.domain.min ?? Number.NEGATIVE_INFINITY
  const maxBound = pixelClipExtentControls.value?.[0]?.domain.max ?? Number.POSITIVE_INFINITY
  return [
    { index: 0, icon: 'ri-arrow-left-line', label: t('clipExtent.left'), limits: { max: Math.max(minBound, right - MIN_FRAME_SIZE) } },
    { index: 1, icon: 'ri-arrow-up-line', label: t('clipExtent.top'), limits: { max: Math.max(minBound, bottom - MIN_FRAME_SIZE) } },
    { index: 2, icon: 'ri-arrow-right-line', label: t('clipExtent.right'), limits: { min: Math.min(maxBound, left + MIN_FRAME_SIZE) } },
    { index: 3, icon: 'ri-arrow-down-line', label: t('clipExtent.bottom'), limits: { min: Math.min(maxBound, top + MIN_FRAME_SIZE) } },
  ]
})

const frameSize = computed(() => {
  const [left, top, right, bottom] = pixelClipExtentArray.value
  const format = pixelClipExtentControls.value?.[0]?.format ?? { maximumFractionDigits: 2 }
  return `${formatValue(right - left, format, locale.value)} × ${formatValue(bottom - top, format, locale.value)} px`
})

function updatePixelClipExtent(index: number, value: number) {
  const pixelClipExtent = [...pixelClipExtentArray.value] as [number, number, number, number]
  if (index === 0) {
    pixelClipExtent[0] = Math.min(value, pixelClipExtent[2] - MIN_FRAME_SIZE)
  }
  else if (index === 1) {
    pixelClipExtent[1] = Math.min(value, pixelClipExtent[3] - MIN_FRAME_SIZE)
  }
  else if (index === 2) {
    pixelClipExtent[2] = Math.max(value, pixelClipExtent[0] + MIN_FRAME_SIZE)
  }
  else if (index === 3) {
    pixelClipExtent[3] = Math.max(value, pixelClipExtent[1] + MIN_FRAME_SIZE)
  }

  handleParameterChange('pixelClipExtent', pixelClipExtent)
}

function handleParameterChange(key: keyof ProjectionParameters, value: unknown) {
  parameterStore.setTerritoryParameter(props.territoryCode, key, value)
}

function handlePositioningChange(key: PositionParameter, axis: number, value: number) {
  const positioning = updatePositioningAxis(effectiveParameters.value, key, axis, value)
  parameterStore.setTerritoryParameters(props.territoryCode, positioning)
}

function isModified(key: TerritoryParameterKey): boolean {
  return compositionStore.territoryParameterDiffersFromReference(props.territoryCode, key)
}

function resetParameter(key: TerritoryParameterKey): void {
  compositionStore.resetTerritoryParameter(props.territoryCode, key)
}

function resetLabel(parameter: string): string {
  return t('territory.parameters.reset', { parameter })
}

const hasPositionParameters = computed(() => {
  return relevantParameters.value.some(p => String(p) === 'rotate' || String(p) === 'center')
})

const hasProjectionSpecificParameters = computed(() => {
  return relevantParameters.value.some(p => String(p) === 'parallels')
})

function isNonNull(values?: number[]) {
  return values?.some(value => value !== 0) ?? false
}

const positionParameter = computed(() => getPositionParameter(props.projectionFamily))

const showRotate = computed(() => {
  return positionParameter.value === 'rotate'
    || isPlacedUpright({ id: effectiveParameters.value.projectionId ?? '', family: props.projectionFamily })
    || isNonNull(effectiveParameters.value.rotate)
})

const rotateAxes = computed(() => [
  { index: 0, prefix: 'λ', label: t('projectionParams.rotateLongitude') },
  { index: 1, prefix: 'φ', label: t('projectionParams.rotateLatitude') },
  { index: 2, prefix: 'γ', label: t('projectionParams.rotateRoll') },
])

const showCenter = computed(() => {
  return positionParameter.value === 'center' || holdsLatitudeInCenter(effectiveParameters.value, props.projectionFamily) || isNonNull(effectiveParameters.value.center)
})

const hasClipAngleParameter = computed(() => {
  return relevantParameters.value.some(p => String(p) === 'clipAngle')
})

const hasPrecisionParameter = computed(() => {
  return relevantParameters.value.some(p => String(p) === 'precision')
})

type GroupId = 'projection' | 'layout' | 'advanced'

const hasProjectionGroup = computed(() => hasPositionParameters.value || hasProjectionSpecificParameters.value)

const hasAdvancedGroup = computed(() => hasClipAngleParameter.value || hasPrecisionParameter.value)

const groupTabs = computed(() => [
  ...(hasProjectionGroup.value ? [{ id: 'projection' as const, label: t('territory.parameters.projectionShort') }] : []),
  { id: 'layout' as const, label: t('territory.parameters.layout') },
  ...(hasAdvancedGroup.value ? [{ id: 'advanced' as const, label: t('territory.parameters.advancedShort') }] : []),
])

const chosenGroup = ref<GroupId>('layout')

const activeGroup = computed(() => groupTabs.value.some(tab => tab.id === chosenGroup.value) ? chosenGroup.value : 'layout')

const { tabId, panelId, onTabKeydown: moveToTab } = useTabList(
  useTemplateRef<HTMLButtonElement[]>('tabButtons'),
  computed(() => groupTabs.value.map(tab => tab.id)),
  activeGroup,
  (group) => { chosenGroup.value = group },
)
</script>

<template>
  <div class="territory-parameter-controls flex flex-col gap-3">
    <ParameterValidationFeedback
      v-if="validationIssues.length > 0"
      :issues="validationIssues"
    />

    <template v-if="relevantParameters.length > 0">
      <div
        role="tablist"
        :aria-label="t('territory.parameters.groupsLabel')"
        class="tabs tabs-box tabs-sm w-full flex-nowrap"
      >
        <button
          v-for="tab in groupTabs"
          :id="tabId(tab.id)"
          ref="tabButtons"
          :key="tab.id"
          type="button"
          role="tab"
          class="tab flex-1 whitespace-nowrap"
          :aria-selected="activeGroup === tab.id"
          :aria-controls="panelId(tab.id)"
          :tabindex="activeGroup === tab.id ? 0 : -1"
          @click="chosenGroup = tab.id"
          @keydown="moveToTab"
        >
          {{ tab.label }}
        </button>
      </div>

      <div
        v-if="hasProjectionGroup"
        v-show="activeGroup === 'projection'"
        :id="panelId('projection')"
        role="tabpanel"
        :aria-labelledby="tabId('projection')"
        class="flex flex-col gap-3"
      >
        <div
          v-if="hasPositionParameters && showRotate && rotateControls"
          class="flex flex-col gap-1"
        >
          <div class="flex min-h-6 items-center justify-between gap-2">
            <span class="text-xs font-medium text-base-content/70">{{ t('projectionParams.rotation') }}</span>
            <button
              v-if="isModified('rotate')"
              type="button"
              class="btn btn-ghost btn-xs btn-square"
              :aria-label="resetLabel(t('projectionParams.rotation'))"
              :title="resetLabel(t('projectionParams.rotation'))"
              @click="resetParameter('rotate')"
            >
              <i
                class="ri-restart-line"
                aria-hidden="true"
              />
            </button>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <NumberField
              v-for="axis in rotateAxes"
              :key="axis.index"
              :model-value="rotate[axis.index]!"
              :label="axis.label"
              :prefix="axis.prefix"
              scrub
              :control="rotateControls[axis.index]!"
              @update:model-value="(value: number) => handlePositioningChange('rotate', axis.index, value)"
            />
          </div>
        </div>

        <div
          v-if="hasPositionParameters && showCenter && centerControls"
          class="flex flex-col gap-1"
        >
          <div class="flex min-h-6 items-center justify-between gap-2">
            <span class="text-xs font-medium text-base-content/70">{{ t('projectionParams.center') }}</span>
            <button
              v-if="isModified('center')"
              type="button"
              class="btn btn-ghost btn-xs btn-square"
              :aria-label="resetLabel(t('projectionParams.center'))"
              :title="resetLabel(t('projectionParams.center'))"
              @click="resetParameter('center')"
            >
              <i
                class="ri-restart-line"
                aria-hidden="true"
              />
            </button>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <NumberField
              v-for="(axis, index) in [
                { prefix: 'λ', label: t('projectionParams.centerLongitude') },
                { prefix: 'φ', label: t('projectionParams.centerLatitude') },
              ]"
              :key="index"
              :model-value="center[index]!"
              :label="axis.label"
              :prefix="axis.prefix"
              scrub
              :control="centerControls[index]!"
              @update:model-value="(value: number) => handlePositioningChange('center', index, value)"
            />
          </div>
        </div>

        <ParallelsControl
          v-if="hasProjectionSpecificParameters && parallelsControls"
          :model-value="parallels"
          :controls="parallelsControls"
          :band="band"
          :can-reset="isModified('parallels')"
          @update:model-value="handleParameterChange('parallels', $event)"
          @reset="resetParameter('parallels')"
        />
      </div>

      <div
        v-show="activeGroup === 'layout'"
        :id="panelId('layout')"
        role="tabpanel"
        :aria-labelledby="tabId('layout')"
        class="flex flex-col gap-3"
      >
        <ParameterInput
          v-if="scaleMultiplierControl"
          :model-value="effectiveParameters.scaleMultiplier ?? parameterRegistry.getDefaultValue('scaleMultiplier')"
          :label="t('projectionParams.scaleMultiplier')"
          :control="scaleMultiplierControl"
          :can-reset="isModified('scaleMultiplier')"
          @update:model-value="(value: number) => handleParameterChange('scaleMultiplier', value)"
          @reset="resetParameter('scaleMultiplier')"
        />

        <template v-if="translateOffsetControls && pixelClipExtentControls">
          <div class="flex flex-col gap-1">
            <div class="flex min-h-6 items-center justify-between gap-2">
              <span class="text-xs font-medium text-base-content/70">{{ t('territory.parameters.position') }}</span>
              <button
                v-if="isModified('translateOffset')"
                type="button"
                class="btn btn-ghost btn-xs btn-square"
                :aria-label="resetLabel(t('territory.parameters.position'))"
                :title="resetLabel(t('territory.parameters.position'))"
                @click="resetParameter('translateOffset')"
              >
                <i
                  class="ri-restart-line"
                  aria-hidden="true"
                />
              </button>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <NumberField
                v-for="(axis, index) in offsetAxes"
                :key="index"
                :model-value="translateOffset[index]!"
                :label="axis.label"
                :prefix="axis.prefix"
                scrub
                :control="translateOffsetControls[index]!"
                @update:model-value="(value: number) => updateTranslateOffset(index, value)"
              />
            </div>
          </div>

          <div class="flex flex-col gap-1">
            <div class="flex min-h-6 items-center justify-between gap-2">
              <span class="text-xs font-medium text-base-content/70">{{ t('projectionParams.frame') }}</span>
              <div class="flex items-center gap-1">
                <span class="text-xs tabular-nums text-base-content/70">{{ frameSize }}</span>
                <button
                  v-if="isModified('pixelClipExtent')"
                  type="button"
                  class="btn btn-ghost btn-xs btn-square"
                  :aria-label="resetLabel(t('projectionParams.frame'))"
                  :title="resetLabel(t('projectionParams.frame'))"
                  @click="resetParameter('pixelClipExtent')"
                >
                  <i
                    class="ri-restart-line"
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <NumberField
                v-for="edge in frameEdges"
                :key="edge.index"
                :model-value="pixelClipExtentArray[edge.index]!"
                :label="edge.label"
                :prefix-icon="edge.icon"
                scrub
                :control="pixelClipExtentControls[edge.index]!"
                :limits="edge.limits"
                @update:model-value="(value: number) => updatePixelClipExtent(edge.index, value)"
              />
            </div>
          </div>
        </template>
      </div>

      <div
        v-if="hasAdvancedGroup"
        v-show="activeGroup === 'advanced'"
        :id="panelId('advanced')"
        role="tabpanel"
        :aria-labelledby="tabId('advanced')"
        class="flex flex-col gap-3"
      >
        <ParameterInput
          v-if="hasClipAngleParameter && clipAngleControl"
          :model-value="effectiveParameters.clipAngle ?? parameterRegistry.getDefaultValue('clipAngle')"
          :label="t('projectionParams.clipAngle')"
          :control="clipAngleControl"
          :can-reset="isModified('clipAngle')"
          @update:model-value="(value: number) => handleParameterChange('clipAngle', value)"
          @reset="resetParameter('clipAngle')"
        />

        <ParameterInput
          v-if="hasPrecisionParameter && precisionControl"
          :model-value="effectiveParameters.precision ?? parameterRegistry.getDefaultValue('precision')"
          :label="t('projectionParams.precision')"
          :control="precisionControl"
          :can-reset="isModified('precision')"
          @update:model-value="(value: number) => handleParameterChange('precision', value)"
          @reset="resetParameter('precision')"
        />
      </div>

      <p class="hidden [@media(hover:hover)]:block text-xs text-base-content/60">
        {{ t('territory.parameters.shortcutsHint') }}
      </p>
    </template>

    <Alert
      v-if="relevantParameters.length === 0"
      type="info"
      size="sm"
    >
      <p class="font-semibold">
        {{ t('territory.parameters.noRelevantParameters') }}
      </p>
      <p class="mt-0.5">
        {{ t('territory.parameters.noRelevantParametersMessage', { family: projectionFamily }) }}
      </p>
    </Alert>
  </div>
</template>
