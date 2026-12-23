<script setup lang="ts">
import { useMutationObserver, useResizeObserver, useScroll } from '@vueuse/core'
import { computed, nextTick, ref, watch } from 'vue'

interface Props {
  showGradient?: boolean
  gradientColor?: string
}

withDefaults(defineProps<Props>(), {
  showGradient: true,
  gradientColor: 'var(--color-base-100)',
})

const scrollContainerRef = ref<HTMLElement>()

const hasScrollableContent = ref(false)

const { arrivedState, measure } = useScroll(scrollContainerRef, {
  offset: { bottom: 1 },
})

function checkOverflow() {
  if (!scrollContainerRef.value) {
    hasScrollableContent.value = false
    return
  }
  const el = scrollContainerRef.value
  hasScrollableContent.value = el.scrollHeight > el.clientHeight
  measure()
}

useResizeObserver(scrollContainerRef, () => {
  checkOverflow()
})

useMutationObserver(
  scrollContainerRef,
  () => {
    nextTick(() => checkOverflow())
  },
  { childList: true, subtree: true },
)

watch(scrollContainerRef, () => {
  nextTick(() => checkOverflow())
}, { immediate: true })

const hasOverflowBottom = computed(() => {
  return hasScrollableContent.value && !arrivedState.bottom
})

const hasOverflowTop = computed(() => {
  return hasScrollableContent.value && !arrivedState.top
})
</script>

<template>
  <div
    :style="{
      '--gradient-color': gradientColor,
    }"
    class="scrollable-content"
    :class="{
      'scrollable-content--has-overflow-bottom': hasOverflowBottom && showGradient,
      'scrollable-content--has-overflow-top': hasOverflowTop && showGradient,
    }"
  >
    <div
      ref="scrollContainerRef"
      class="scrollable-content__container"
    >
      <slot />
    </div>
  </div>
</template>

<style scoped>
.scrollable-content {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 0; /* Important for flex children to shrink */
  height: 100%;
}

.scrollable-content__container {
  overflow-y: auto;
  flex: 1;
  /* Room for the focus outline of a control at the edge */
  margin: -0.25rem;
  padding: 0.25rem;
}

/* Gradient pseudo-elements - always present but opacity controlled */
.scrollable-content::after,
.scrollable-content::before {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  height: 2rem;
  pointer-events: none;
  z-index: 10;
  opacity: 0;
  transition: opacity var(--transition-fade) var(--transition-easing);
}

.scrollable-content::after {
  bottom: 0;
  background: linear-gradient(to bottom, transparent, var(--gradient-color));
}

.scrollable-content::before {
  top: 0;
  background: linear-gradient(to top, transparent, var(--gradient-color));
}

/* Show gradients when overflow is detected */
.scrollable-content--has-overflow-bottom::after {
  opacity: 1;
}

.scrollable-content--has-overflow-top::before {
  opacity: 1;
}
</style>
