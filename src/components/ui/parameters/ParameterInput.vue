<script setup lang="ts">
import type { AxisControl } from '@/core/parameters'
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import NumberField from '@/components/ui/parameters/NumberField.vue'
import ParameterTrack from '@/components/ui/parameters/ParameterTrack.vue'

interface Props {
  label: string
  modelValue: number
  control: AxisControl
  canReset?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  canReset: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: number]
  'reset': []
}>()

const { t } = useI18n()
const inputId = useId()
const hasTrack = computed(() => props.control.track !== undefined && 'scale' in props.control.track)
const resetLabel = computed(() => t('territory.parameters.reset', { parameter: props.label }))
</script>

<template>
  <div>
    <div class="mb-1 flex items-center justify-between gap-2">
      <label
        :for="inputId"
        class="text-xs font-medium text-base-content/70 cursor-pointer"
      >
        {{ label }}
      </label>
      <div class="flex items-center gap-1">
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
        <div class="w-24 flex-none">
          <NumberField
            :id="inputId"
            :model-value="modelValue"
            :label="label"
            :control="control"
            @update:model-value="(value: number) => emit('update:modelValue', value)"
          />
        </div>
      </div>
    </div>
    <ParameterTrack
      v-if="hasTrack"
      :model-value="modelValue"
      :control="control"
      @update:model-value="(value: number) => emit('update:modelValue', value)"
    />
  </div>
</template>
