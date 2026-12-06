<script setup lang="ts">
import type { ViewMode } from '@/types'
import type { AtlasId } from '@/types/branded'
import { breakpointsTailwind, useBreakpoints } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import AtlasPicker from '@/components/configuration/AtlasPicker.vue'
import StartSelector from '@/components/configuration/StartSelector.vue'
import DropdownControl from '@/components/ui/forms/DropdownControl.vue'
import { useCompositionLossGuard } from '@/composables/useCompositionLossGuard'
import { useViewMode } from '@/composables/useViewMode'
import { useViewState } from '@/composables/useViewState'
import { useCompositionStore } from '@/stores/composition'
import { useViewStore } from '@/stores/view'
import { getViewModeIcon } from '@/utils/view-modes'

const { viewModeOptions } = useViewMode()
const { viewOrchestration, isFreeWorldMode } = useViewState()

const { t } = useI18n()
// Below xl, the map column is too narrow for the two selectors and the actions on one row
const isBelowXl = useBreakpoints(breakpointsTailwind).smaller('xl')
const compositionStore = useCompositionStore()
const viewStore = useViewStore()

const pickerOpen = ref(false)
const { confirmLoss } = useCompositionLossGuard()

async function openFreeWorld() {
  if (await confirmLoss(t('zones.loss.openFreeWorld'))) {
    await compositionStore.openFreeWorld()
  }
}

async function selectAtlas(atlasId: AtlasId) {
  if (await confirmLoss(t('zones.loss.openAtlas'))) {
    await compositionStore.selectAtlas(atlasId)
  }
}

async function selectViewMode(viewMode: ViewMode) {
  if (await confirmLoss(t('zones.loss.changeView'))) {
    await compositionStore.selectViewMode(viewMode)
  }
}

// The starting point has no state of its own: the free world is the atlas world in the custom composite view.
// Atlas, chosen from the free world, opens the window of the atlases, and closing it keeps the free world
const start = computed({
  get: () => isFreeWorldMode.value ? 'world' as const : 'atlas' as const,
  set: (value) => {
    if (value === start.value) {
      return
    }
    if (value === 'world') {
      void openFreeWorld()
    }
    else {
      pickerOpen.value = true
    }
  },
})

const viewModeOptionsWithIcons = computed(() => {
  return viewModeOptions.value.map(mode => ({
    ...mode,
    icon: getViewModeIcon(mode.value as any),
  }))
})
</script>

<template>
  <!-- The actions slot is rendered at two places so that the DOM order follows the visual order: after the atlas below xl, where the view selector takes its own row, after the view selector from xl -->
  <div class="flex flex-wrap items-start gap-x-3 gap-y-2 xl:flex-nowrap">
    <StartSelector v-model="start" />
    <AtlasPicker
      v-model:open="pickerOpen"
      class="lg:w-56"
      :show-trigger="!isFreeWorldMode"
      @choose="selectAtlas($event)"
    />
    <div
      v-if="isBelowXl"
      class="ml-auto"
    >
      <slot name="actions" />
    </div>
    <DropdownControl
      v-if="!isFreeWorldMode"
      class="min-w-0 max-xl:basis-full xl:w-80 xl:flex-none"
      hide-label
      :model-value="viewStore.viewMode"
      :label="t('mode.view')"
      icon="ri-layout-grid-line"
      :disabled="viewOrchestration.isViewModeDisabled.value"
      :options="viewModeOptionsWithIcons"
      @update:model-value="selectViewMode($event as ViewMode)"
    />
    <div
      v-if="!isBelowXl"
      class="ml-auto"
    >
      <slot name="actions" />
    </div>
  </div>
</template>
