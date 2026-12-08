<script setup lang="ts">
import type { AtlasId } from '@/types/branded'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import AtlasPicker from '@/components/configuration/AtlasPicker.vue'
import StartSelector from '@/components/configuration/StartSelector.vue'
import { useCompositionLossGuard } from '@/composables/useCompositionLossGuard'
import { useViewState } from '@/composables/useViewState'
import { useCompositionStore } from '@/stores/composition'

const { isFreeWorldMode } = useViewState()

const { t } = useI18n()
const compositionStore = useCompositionStore()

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

// The starting point has no state of its own: the free world is the atlas world.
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
</script>

<template>
  <div class="flex flex-wrap items-start gap-x-3 gap-y-2">
    <StartSelector v-model="start" />
    <AtlasPicker
      v-model:open="pickerOpen"
      class="lg:w-56"
      :show-trigger="!isFreeWorldMode"
      @choose="selectAtlas($event)"
    />
    <div class="ml-auto">
      <slot name="actions" />
    </div>
  </div>
</template>
