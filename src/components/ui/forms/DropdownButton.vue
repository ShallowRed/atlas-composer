<script setup lang="ts">
import type { DropdownOption } from './DropdownControl.vue'
import { computed, ref } from 'vue'
import DropdownOptionIcon from './DropdownOptionIcon.vue'
import DropdownSelectedOption from './DropdownSelectedOption.vue'

interface Props {
  id?: string
  disabled: boolean
  selectedOption: DropdownOption | null
  ariaExpanded?: boolean
  ariaControls?: string
  ariaLabel?: string
  ariaLabelledby?: string
  ariaActivedescendant?: string
  inline?: boolean
  icon?: string
  showSelectedIcon?: boolean
  showStaticIcon?: boolean
  showSelectedLabel?: boolean
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
}

const props = withDefaults(defineProps<Props>(), {
  id: undefined,
  ariaExpanded: false,
  ariaControls: undefined,
  ariaLabel: undefined,
  ariaLabelledby: undefined,
  ariaActivedescendant: undefined,
  inline: false,
  icon: undefined,
  showSelectedIcon: true,
  showStaticIcon: true,
  showSelectedLabel: true,
  size: 'md',
})

const emit = defineEmits<{
  click: []
  keydown: [event: KeyboardEvent]
  blur: [event: FocusEvent]
}>()

const buttonRef = ref<HTMLElement | null>(null)

const sizeClasses = {
  'xs': { button: 'btn-xs', text: 'text-xs', icon: 'text-xs' },
  'sm': { button: 'btn-sm', text: 'text-sm', icon: 'text-base' },
  'md': { button: 'btn-md', text: 'text-base', icon: 'text-lg' },
  'lg': { button: 'btn-lg', text: 'text-lg', icon: 'text-xl' },
  'xl': { button: 'btn-xl', text: 'text-xl', icon: 'text-2xl' },
  '2xl': { button: 'text-2xl', text: 'text-2xl', icon: 'text-3xl' },
}

const currentSizeClasses = computed(() => sizeClasses[props.size])

defineExpose({
  buttonRef,
})
</script>

<template>
  <!-- Inline button (navbar, etc.) -->
  <button
    v-if="inline"
    :id="id"
    ref="buttonRef"
    type="button"
    class="btn btn-ghost font-normal"
    :class="[
      currentSizeClasses.button,
      currentSizeClasses.text,
      { 'btn-disabled': disabled },
    ]"
    :disabled="disabled"
    role="combobox"
    aria-haspopup="listbox"
    :aria-expanded="ariaExpanded"
    :aria-controls="ariaControls"
    :aria-label="ariaLabel"
    :aria-activedescendant="ariaActivedescendant"
    @click="emit('click')"
    @keydown="emit('keydown', $event)"
    @blur="emit('blur', $event)"
  >
    <DropdownOptionIcon
      v-if="showSelectedIcon && selectedOption?.icon"
      :icon="selectedOption.icon"
      :class="currentSizeClasses.icon"
    />
    <i
      v-else-if="showStaticIcon && icon"
      :class="[icon, currentSizeClasses.icon]"
      aria-hidden="true"
    />
    <span
      v-if="showSelectedLabel"
      class="ml-1"
    >
      {{ selectedOption?.label || '' }}
    </span>
  </button>

  <!-- Standard button (fieldset) -->
  <button
    v-else
    :id="id"
    ref="buttonRef"
    type="button"
    class="select select-sm w-full"
    :disabled="disabled"
    role="combobox"
    aria-haspopup="listbox"
    :aria-expanded="ariaExpanded"
    :aria-controls="ariaControls"
    :aria-labelledby="ariaLabelledby"
    :aria-activedescendant="ariaActivedescendant"
    @click="emit('click')"
    @keydown="emit('keydown', $event)"
    @blur="emit('blur', $event)"
  >
    <DropdownSelectedOption :selected-option="selectedOption" />
  </button>
</template>
