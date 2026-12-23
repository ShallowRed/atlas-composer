<script setup lang="ts">
import { computed } from 'vue'

interface Props {
  label: string
  modelValue?: boolean
  disabled?: boolean
  size?: 'xs' | 'sm' | 'md' | 'lg'
}

const props = withDefaults(defineProps<Props>(), {
  modelValue: false,
  disabled: false,
  size: 'sm',
})

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  'change': [value: boolean]
}>()

const sizeClasses: Record<NonNullable<Props['size']>, string> = {
  xs: 'toggle-xs',
  sm: 'toggle-sm',
  md: 'toggle-md',
  lg: 'toggle-lg',
}

const textClasses: Record<NonNullable<Props['size']>, string> = {
  xs: 'text-xs',
  sm: 'text-xs',
  md: 'text-sm font-medium',
  lg: 'text-sm font-medium',
}

const localValue = computed({
  get: () => props.modelValue,
  set: (value: boolean | undefined) => {
    if (value !== undefined) {
      emit('update:modelValue', value)
      emit('change', value)
    }
  },
})
</script>

<template>
  <label
    class="inline-flex items-center gap-2 py-1 text-base-content select-none"
    :class="[
      textClasses[size],
      disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
    ]"
  >
    <input
      v-model="localValue"
      type="checkbox"
      :disabled="disabled"
      class="toggle"
      :class="sizeClasses[size]"
    >
    <span>{{ label }}</span>
  </label>
</template>
