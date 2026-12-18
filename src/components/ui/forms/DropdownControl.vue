<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import DropdownButton from './DropdownButton.vue'
import DropdownMenu from './DropdownMenu.vue'

export interface DropdownOption {
  value: string
  label: string
  icon?: string
  badge?: string
}

export interface DropdownOptionGroup {
  key?: string
  label: string
  icon?: string
  options?: DropdownOption[]
}

type Option = DropdownOption
type OptionGroup = DropdownOptionGroup

interface Props {
  label: string
  icon?: string
  modelValue?: string | null
  disabled?: boolean
  options?: Option[]
  optionGroups?: OptionGroup[]
  hideLabel?: boolean
  inline?: boolean // For inline use (e.g., in navbar) - removes fieldset wrapper
  showSelectedIcon?: boolean // For inline buttons - whether to show selected option's icon (default: true)
  showStaticIcon?: boolean // For inline buttons - whether to show the static icon (default: true)
  showSelectedLabel?: boolean // For inline buttons - whether to show selected option's label (default: true)
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' // Button size for inline buttons (default: 'md')
}

const props = withDefaults(defineProps<Props>(), {
  icon: undefined,
  modelValue: undefined,
  disabled: false,
  options: undefined,
  optionGroups: undefined,
  hideLabel: false,
  inline: false,
  showSelectedIcon: true,
  showStaticIcon: true,
  showSelectedLabel: true,
  size: 'md',
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
  'change': [value: string]
}>()

const isOpen = ref(false)
const id = useId()
const anchor = `--dropdown-${id}`
const labelId = `dropdown-label-${id}`
const optionIdPrefix = `dropdown-option-${id}`
const menuId = `dropdown-menu-${id}`
const buttonComponentRef = ref<InstanceType<typeof DropdownButton> | null>(null)
const dropdownRef = ref<HTMLElement | null>(null)
const focusedIndex = ref(-1)

const localValue = computed({
  get: () => props.modelValue,
  set: (value: string | undefined) => {
    if (value !== undefined) {
      emit('update:modelValue', value)
      emit('change', value)
    }
  },
})

const selectedOption = computed(() => {
  if (!localValue.value)
    return null

  if (props.options) {
    return props.options.find(opt => opt.value === localValue.value)
  }

  if (props.optionGroups) {
    for (const group of props.optionGroups) {
      const found = group.options?.find(opt => opt.value === localValue.value)
      if (found)
        return found
    }
  }

  return null
})

const allOptions = computed<Option[]>(() => {
  if (props.options) {
    return props.options
  }

  if (props.optionGroups) {
    return props.optionGroups.flatMap(group => group.options || [])
  }

  return []
})

function selectOption(value: string) {
  // The button has the focus before the choice, so that a window that the choice opens gives it back there
  closeDropdown()
  localValue.value = value
}

function handleBlur(event: FocusEvent) {
  const relatedTarget = event.relatedTarget as Node | null
  if (dropdownRef.value && relatedTarget && dropdownRef.value.contains(relatedTarget)) {
    return
  }

  setTimeout(() => {
    isOpen.value = false
    focusedIndex.value = -1
  }, 150)
}

function handleKeyDown(event: KeyboardEvent) {
  if (props.disabled)
    return

  switch (event.key) {
    case 'Enter':
    case ' ':
      event.preventDefault()
      if (!isOpen.value) {
        openDropdown()
      }
      else if (focusedIndex.value >= 0 && focusedIndex.value < allOptions.value.length) {
        const option = allOptions.value[focusedIndex.value]
        if (option) {
          selectOption(option.value)
        }
      }
      break

    case 'Escape':
      // A closed menu leaves Escape to the window that contains it
      if (isOpen.value) {
        event.preventDefault()
        closeDropdown()
      }
      break

    // The arrows move the focus in the open menu, and Enter or Space chooses: https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-select-only/
    case 'ArrowDown':
      event.preventDefault()
      if (isOpen.value) {
        focusedIndex.value = Math.min(focusedIndex.value + 1, allOptions.value.length - 1)
      }
      else {
        openDropdown()
      }
      break

    case 'ArrowUp':
      event.preventDefault()
      if (isOpen.value) {
        focusedIndex.value = Math.max(focusedIndex.value - 1, 0)
      }
      else {
        openDropdown()
      }
      break

    case 'Home':
      if (isOpen.value) {
        event.preventDefault()
        focusedIndex.value = 0
      }
      break

    case 'End':
      if (isOpen.value) {
        event.preventDefault()
        focusedIndex.value = allOptions.value.length - 1
      }
      break

    // Tab chooses the option that the arrows reach, then moves the focus as usual
    case 'Tab':
      if (isOpen.value) {
        const option = allOptions.value[focusedIndex.value]
        if (option && option.value !== localValue.value) {
          selectOption(option.value)
        }
        else {
          closeDropdown()
        }
      }
      break
  }
}

function openDropdown() {
  isOpen.value = true
  const selectedIndex = allOptions.value.findIndex(opt => opt.value === localValue.value)
  focusedIndex.value = selectedIndex >= 0 ? selectedIndex : 0
}

function closeDropdown() {
  isOpen.value = false
  focusedIndex.value = -1
  buttonComponentRef.value?.buttonRef?.focus()
}

function handleOptionKeyDown(event: KeyboardEvent, value: string) {
  switch (event.key) {
    case 'Enter':
    case ' ':
      event.preventDefault()
      selectOption(value)
      break
  }
}

function getOptionId(index: number): string {
  return `${optionIdPrefix}-${index}`
}

watch(focusedIndex, (newIndex) => {
  if (newIndex >= 0 && isOpen.value) {
    nextTick(() => {
      const optionElement = document.getElementById(getOptionId(newIndex))
      if (optionElement) {
        optionElement.scrollIntoView({
          // behavior: 'smooth',
          block: 'nearest',
          inline: 'nearest',
        })
      }
    })
  }
})
</script>

<template>
  <!-- Inline version (for navbar, etc.) -->
  <div
    v-if="inline"
    ref="dropdownRef"
    class="inline-block"
  >
    <DropdownButton
      ref="buttonComponentRef"
      :disabled="disabled"
      :selected-option="selectedOption ?? null"
      :aria-expanded="isOpen"
      :aria-controls="isOpen ? menuId : undefined"
      :aria-label="label"
      :aria-activedescendant="focusedIndex >= 0 ? getOptionId(focusedIndex) : undefined"
      :inline="true"
      :style="{ anchorName: anchor }"
      :icon="icon"
      :show-selected-icon="showSelectedIcon"
      :show-static-icon="showStaticIcon"
      :show-selected-label="showSelectedLabel"
      :size="size"
      @click="isOpen ? closeDropdown() : openDropdown()"
      @keydown="handleKeyDown"
      @blur="handleBlur"
    />

    <DropdownMenu
      :options="options"
      :option-groups="optionGroups"
      :is-open="isOpen"
      :local-value="localValue"
      :aria-label="label"
      :inline="true"
      :anchor="anchor"
      :option-id-prefix="optionIdPrefix"
      :menu-id="menuId"
      :focused-index="focusedIndex"
      :size="size"
      @select="selectOption"
      @keydown="handleOptionKeyDown"
    />
  </div>

  <!-- Standard fieldset version -->
  <div
    v-else
    class="flex flex-col gap-1"
  >
    <label
      :id="labelId"
      class="flex min-h-6 items-center gap-1 text-xs font-medium text-base-content/70"
      :class="{ 'sr-only': hideLabel }"
    >
      <i
        v-if="icon"
        :class="icon"
        aria-hidden="true"
      />
      {{ label }}
    </label>

    <div
      ref="dropdownRef"
      class="w-full"
    >
      <DropdownButton
        ref="buttonComponentRef"
        :style="{ anchorName: anchor }"
        :disabled="disabled"
        :selected-option="selectedOption ?? null"
        :aria-expanded="isOpen"
        :aria-controls="isOpen ? menuId : undefined"
        :aria-labelledby="labelId"
        :aria-activedescendant="focusedIndex >= 0 ? getOptionId(focusedIndex) : undefined"
        @click="isOpen ? closeDropdown() : openDropdown()"
        @keydown="handleKeyDown"
        @blur="handleBlur"
      />

      <DropdownMenu
        :options="options"
        :option-groups="optionGroups"
        :is-open="isOpen"
        :local-value="localValue"
        :aria-labelledby="labelId"
        :anchor="anchor"
        :option-id-prefix="optionIdPrefix"
        :menu-id="menuId"
        :focused-index="focusedIndex"
        @select="selectOption"
        @keydown="handleOptionKeyDown"
      />
    </div>
  </div>
</template>

<style scoped>
.btn:focus, .btn:focus-visible {
  outline: 2px solid var(--color-neutral);
  outline-offset: 2px;
}

@keyframes dropdown-appear {
  from {
    opacity: 0;
    transform: translateY(-1rem);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
