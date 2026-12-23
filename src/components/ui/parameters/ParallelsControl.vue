<script setup lang="ts">
import type { AxisControl, LatitudeBand } from '@/core/parameters'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import LatitudeBandSlider from '@/components/ui/parameters/LatitudeBandSlider.vue'
import NumberField from '@/components/ui/parameters/NumberField.vue'
import Alert from '@/components/ui/primitives/Alert.vue'
import { orderedPairLimits, parallelsForBand } from '@/core/parameters'

const props = withDefaults(defineProps<{
  modelValue: [number, number]
  controls: readonly AxisControl[]
  // Latitudes covered by the territories, null when none is known
  band: LatitudeBand | null
  canReset?: boolean
}>(), {
  canReset: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: [number, number]]
  'reset': []
}>()

const { t } = useI18n()

const resetLabel = computed(() => t('territory.parameters.reset', { parameter: t('projectionParams.parallels') }))

const limits = computed(() => orderedPairLimits(props.modelValue, props.controls[0]!.format))

const isCylindrical = computed(() => props.modelValue[0] === -props.modelValue[1])

const recommendedParallels = computed(() => props.band ? parallelsForBand(props.band) : null)

const isAtRecommended = computed(() => {
  const recommended = recommendedParallels.value
  return recommended !== null && props.modelValue[0] === recommended[0] && props.modelValue[1] === recommended[1]
})

function updateParallel(index: number, value: number) {
  const updated: [number, number] = [...props.modelValue]
  updated[index] = value
  emit('update:modelValue', updated)
}
</script>

<template>
  <div class="flex flex-col gap-1">
    <div class="flex min-h-6 items-center justify-between gap-2">
      <span class="text-xs font-medium text-base-content/70">{{ t('projectionParams.parallels') }}</span>
      <div class="flex items-center gap-1">
        <button
          v-if="recommendedParallels"
          type="button"
          class="btn btn-ghost btn-xs font-normal text-base-content/70"
          :disabled="isAtRecommended"
          @click="emit('update:modelValue', recommendedParallels)"
        >
          {{ t('projectionParams.parallelsRule') }}
        </button>
        <button
          v-if="canReset"
          type="button"
          class="btn btn-ghost btn-xs btn-square"
          :aria-label="resetLabel"
          :title="resetLabel"
          @click="emit('reset')"
        >
          <i
            class="ri-restart-line"
            aria-hidden="true"
          />
        </button>
      </div>
    </div>
    <LatitudeBandSlider
      v-if="band"
      :model-value="modelValue"
      :band="band"
      :control="controls[0]!"
      @update:model-value="emit('update:modelValue', $event)"
    />
    <div class="grid grid-cols-2 gap-2">
      <NumberField
        v-for="index in [0, 1]"
        :key="index"
        :model-value="modelValue[index]!"
        :label="index === 0 ? t('projectionParams.parallel1') : t('projectionParams.parallel2')"
        :prefix="index === 0 ? 'φ₁' : 'φ₂'"
        scrub
        :control="controls[index]!"
        :limits="limits[index]"
        @update:model-value="(value: number) => updateParallel(index, value)"
      />
    </div>
    <Alert
      v-if="isCylindrical"
      type="warning"
      size="xs"
    >
      {{ t('projectionParams.cylindricalParallels') }}
    </Alert>
  </div>
</template>
