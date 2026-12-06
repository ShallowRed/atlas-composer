<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import ImportControls from '@/components/ui/import/ImportControls.vue'
import GlobalProjectionControls from '@/components/ui/parameters/GlobalProjectionControls.vue'
import TerritoriesControl from '@/components/ui/parameters/TerritoriesControl.vue'
import PresetSelector from '@/components/ui/presets/PresetSelector.vue'
import Alert from '@/components/ui/primitives/Alert.vue'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import { useTerritoryTransforms } from '@/composables/useTerritoryTransforms'
import { useViewState } from '@/composables/useViewState'

const { t } = useI18n()

const {
  shouldShowEmptyState,
} = useTerritoryTransforms()

const { hasSelectedTerritory } = useSelectedTerritory()
const { isFreeWorldMode } = useViewState()
</script>

<template>
  <div>
    <Alert
      v-if="shouldShowEmptyState"
      type="info"
    >
      {{ isFreeWorldMode ? t('zones.empty') : t('territory.noOverseas') }}
    </Alert>

    <div
      v-show="!hasSelectedTerritory"
      class="flex flex-col gap-3 mb-8"
    >
      <PresetSelector v-if="!isFreeWorldMode" />
      <ImportControls />
    </div>

    <div
      v-show="!hasSelectedTerritory"
      class="collapse collapse-arrow border-y rounded-none border-base-300 mb-6"
    >
      <input type="checkbox">
      <h3 class="collapse-title text-sm font-semibold pl-0">
        <i class="ri-square-line mr-1" />
        {{ t('projectionControls.global.title') }}
      </h3>
      <div class="collapse-content px-0">
        <GlobalProjectionControls />
      </div>
    </div>

    <TerritoriesControl />
  </div>
</template>
