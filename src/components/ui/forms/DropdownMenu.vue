<script setup lang="ts">
import type { DropdownOption, DropdownOptionGroup } from './DropdownControl.vue'
import { computed } from 'vue'
import DropdownOptionItem from './DropdownOptionItem.vue'

interface Props {
  options?: DropdownOption[]
  optionGroups?: DropdownOptionGroup[]
  isOpen: boolean
  localValue?: string | null
  ariaLabelledby?: string
  ariaLabel?: string
  inline?: boolean
  focusedIndex: number
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
  // The anchor-name of the button that the menu opens next to
  anchor: string
  // The identifier of an option is this prefix and its index, which aria-activedescendant of the button reads
  optionIdPrefix: string
  // The identifier of the menu, which aria-controls of the button reads
  menuId: string
}

const props = defineProps<Props>()

const emit = defineEmits<{
  select: [value: string]
  keydown: [event: KeyboardEvent, value: string]
}>()

const hasGroups = computed(() => Boolean(props.optionGroups))

const indexedGroups = computed(() => {
  let offset = 0
  return (props.optionGroups ?? []).map((group, groupIndex) => {
    const items = (group.options ?? []).map((option) => {
      const index = offset++
      return { option, index }
    })
    return {
      key: group.key ?? group.label,
      labelId: `${props.menuId}-group-${groupIndex}`,
      label: group.label,
      icon: group.icon,
      items,
    }
  })
})

const menuClasses = computed(() => {
  if (props.inline) {
    return props.optionGroups
      ? 'dropdown-end w-56 max-h-96 overflow-y-auto gap-2'
      : 'dropdown-end w-52 gap-1'
  }
  return props.optionGroups
    ? 'labelled-menu gap-4'
    : 'labelled-menu gap-1'
})

function getOptionId(index: number): string {
  return `${props.optionIdPrefix}-${index}`
}

function isOptionFocused(index: number): boolean {
  return props.focusedIndex === index
}

// The menu opens as a popover: the top layer keeps it out of the overflow of its containers
function showPopover(element: unknown) {
  if (element instanceof HTMLElement && !element.matches(':popover-open')) {
    element.showPopover()
  }
}

function handleSelect(value: string) {
  emit('select', value)
}

function handleKeydown(event: KeyboardEvent, value: string) {
  emit('keydown', event, value)
}
</script>

<template>
  <ul
    v-if="isOpen && (hasGroups || options)"
    :id="menuId"
    :ref="showPopover"
    role="listbox"
    :aria-label="inline ? ariaLabel : undefined"
    :aria-labelledby="inline ? undefined : ariaLabelledby"
    popover="manual"
    :style="{ positionAnchor: anchor }"
    class="dropdown dropdown-content menu bg-base-100 rounded-box border-(length:--border) border-base-300 shadow-sm"
    :class="menuClasses"
    @mousedown.prevent
    @click.stop
  >
    <template v-if="hasGroups">
      <li
        v-for="group in indexedGroups"
        :key="group.key"
        role="presentation"
      >
        <span
          :id="group.labelId"
          class="menu-title flex items-center gap-1"
        >
          <i
            v-if="group.icon"
            :class="group.icon"
            aria-hidden="true"
          />
          {{ group.label }}
        </span>
        <ul
          role="group"
          :aria-labelledby="group.labelId"
          class="flex flex-col gap-1"
        >
          <li
            v-for="{ option, index } in group.items"
            :key="option.value"
            role="presentation"
          >
            <DropdownOptionItem
              :option="option"
              :option-id="getOptionId(index)"
              :is-selected="localValue === option.value"
              :is-focused="isOptionFocused(index)"
              :show-badge-inline="true"
              @select="handleSelect"
              @keydown="handleKeydown"
            />
          </li>
        </ul>
      </li>
    </template>

    <template v-else-if="options">
      <li
        v-for="(option, index) in options"
        :key="option.value"
        role="presentation"
      >
        <DropdownOptionItem
          :option="option"
          :option-id="getOptionId(index)"
          :is-selected="localValue === option.value"
          :is-focused="isOptionFocused(index)"
          @select="handleSelect"
          @keydown="handleKeydown"
        />
      </li>
    </template>
  </ul>
</template>

<style scoped>
/* Force single column layout and proper scrolling */
.dropdown-content.menu {
  display: flex;
  flex-direction: column;
  flex-wrap: nowrap !important;
}

/* The menu opens on the other side of its button when the viewport has no room for it */
.dropdown[popover] {
  inset: auto;
  margin: 0.5rem 0;
  position-try-fallbacks: flip-block, flip-inline, flip-block flip-inline;
}

/* The menu of a labelled dropdown: at least as wide as its button, scrolled past 24rem */
.labelled-menu {
  min-width: anchor-size(width);
  max-width: 400px;
  max-height: 24rem;
  overflow: hidden auto;
}

/* Ensure menu items don't wrap */
.dropdown-content.menu li {
  width: 100%;
  flex-shrink: 0;
}
</style>
