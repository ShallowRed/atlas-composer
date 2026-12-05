<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import DropdownControl from '@/components/ui/forms/DropdownControl.vue'
import TerritorySetManager from '@/components/ui/parameters/TerritorySetManager.vue'
import { useTerritoryModeOptions } from '@/composables/useTerritoryModeOptions'
import { useViewState } from '@/composables/useViewState'
import { useViewStore } from '@/stores/view'

const { t } = useI18n()
const viewStore = useViewStore()
const { viewOrchestration, isCompositeCustomMode } = useViewState()
const { options: territoryModeOptions } = useTerritoryModeOptions()

const selectedModeLabel = computed(() => viewOrchestration.shouldShowTerritorySelector.value
  ? territoryModeOptions.value.find(option => option.value === viewStore.territoryMode)?.label
  : undefined)
</script>

<template>
  <div class="collapse collapse-arrow border-y rounded-none border-base-300">
    <input type="checkbox">
    <div class="collapse-title text-sm font-semibold pl-0">
      <span class="flex items-center gap-2">
        <i class="ri-map-pin-range-line" />
        <span>{{ t('mode.select') }}</span>
      </span>
      <span
        v-if="selectedModeLabel"
        class="block pl-6 mt-1 text-xs font-normal opacity-70"
      >{{ selectedModeLabel }}</span>
    </div>
    <div class="collapse-content px-0">
      <DropdownControl
        v-if="viewOrchestration.shouldShowTerritorySelector.value"
        v-model="viewStore.territoryMode"
        :label="t('mode.select')"
        icon="ri-map-pin-range-line"
        :options="territoryModeOptions"
      />
      <TerritorySetManager v-if="isCompositeCustomMode" />
    </div>
  </div>
</template>
