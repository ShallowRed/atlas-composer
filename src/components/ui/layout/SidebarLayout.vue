<script setup lang="ts">
import { breakpointsTailwind, useBreakpoints } from '@vueuse/core'
import { useTemplateRef } from 'vue'
import { usePopoverMenu } from '@/composables/usePopoverMenu'

defineProps<{
  label: string
  // The place of the reader, on the button that opens the navigation below lg
  current: string
}>()

const isCompact = useBreakpoints(breakpointsTailwind).smaller('lg')
const { menuId, anchor, closeOnLink } = usePopoverMenu(useTemplateRef<HTMLElement>('nav'))
</script>

<template>
  <div class="grid gap-x-10 gap-y-4 lg:grid-cols-[14rem_minmax(0,1fr)]">
    <div
      v-if="isCompact"
      class="sticky top-0 z-20 -mx-4 bg-base-200 px-4 py-2 sm:-mx-6 sm:px-6"
    >
      <button
        type="button"
        class="btn h-11 w-full justify-between bg-base-100 font-medium"
        :popovertarget="menuId"
        :style="{ anchorName: anchor }"
      >
        <span class="truncate">{{ current }}</span>
        <i
          class="ri-arrow-down-s-line text-lg"
          aria-hidden="true"
        />
      </button>
    </div>
    <nav
      :id="menuId"
      ref="nav"
      :aria-label="label"
      :popover="isCompact ? 'auto' : null"
      :style="isCompact ? { positionAnchor: anchor } : undefined"
      :class="isCompact
        ? 'dropdown mt-1 max-h-[70dvh] w-[anchor-size(width)] overflow-y-auto rounded-box border-(length:--border) border-base-300 bg-base-100 shadow-sm [&_:is(a,button)]:min-h-11 [&_:is(a,button)]:content-center'
        : 'sticky top-6 -ml-3 max-h-[calc(100dvh-8.5rem)] self-start overflow-y-auto'"
      @click="closeOnLink"
    >
      <slot name="nav" />
    </nav>
    <div class="min-w-0">
      <slot />
    </div>
  </div>
</template>
