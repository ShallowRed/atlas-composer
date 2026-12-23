<script setup lang="ts">
import type { DropdownOption } from './DropdownControl.vue'
import { computed } from 'vue'
import DropdownOptionIcon from './DropdownOptionIcon.vue'

interface Props {
  option: DropdownOption
  optionId: string
  isSelected: boolean
  isFocused?: boolean
  showBadgeInline?: boolean // When true, badge is shown inline with label (for option groups)
}

const props = defineProps<Props>()

const emit = defineEmits<{
  select: [value: string]
  keydown: [event: KeyboardEvent, value: string]
}>()

const isBadgeIcon = computed(() => {
  return props.option.badge?.startsWith('ri-')
})

const badgeClasses = computed(() => {
  if (!props.option.badge)
    return ''
  return props.option.badge
})

function handleClick(value: string) {
  emit('select', value)
}

function handleKeyDown(event: KeyboardEvent, value: string) {
  emit('keydown', event, value)
}
</script>

<template>
  <button
    :id="optionId"
    type="button"
    role="option"
    tabindex="-1"
    :aria-selected="isSelected"
    :class="{
      'menu-active': isSelected,
      'menu-focus outline-2 -outline-offset-2 outline-base-content': isFocused,
    }"
    @mousedown.prevent
    @click="handleClick(option.value)"
    @keydown="handleKeyDown($event, option.value)"
  >
    <DropdownOptionIcon :icon="option.icon" />

    <!-- Badge shown inline with label (for option groups) -->
    <div
      v-if="option.badge && showBadgeInline"
      class="w-full flex items-center justify-between gap-2"
    >
      <span class="flex items-center gap-1.5">
        <i
          v-if="isBadgeIcon"
          :class="badgeClasses"
          class="text-sm shrink-0"
          :title="option.badgeLabel"
          aria-hidden="true"
        />
        <span
          v-else
          class="badge badge-soft badge-xs"
          :title="option.badgeLabel"
        >{{ option.badge }}</span>
        <span>{{ option.label }}</span>
        <span
          v-if="option.badgeLabel"
          class="sr-only"
        >
          ({{ option.badgeLabel }})
        </span>
      </span>
    </div>

    <!-- Standard layout: badge icon (left), label -->
    <template v-else>
      <i
        v-if="option.badge && isBadgeIcon"
        :class="badgeClasses"
        class="text-sm shrink-0"
        :title="option.badgeLabel"
        aria-hidden="true"
      />
      <span
        v-else-if="option.badge"
        class="badge badge-soft badge-xs"
        :title="option.badgeLabel"
      >{{ option.badge }}</span>
      {{ option.label }}
      <span
        v-if="option.badgeLabel"
        class="sr-only"
      >
        ({{ option.badgeLabel }})
      </span>
    </template>
  </button>
</template>
