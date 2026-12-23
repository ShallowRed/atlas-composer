<script setup lang="ts">
import type { TerritoryCode } from '@/types/branded'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ProposalOptionsControls from '@/components/configuration/ProposalOptionsControls.vue'
import DropdownControl from '@/components/ui/forms/DropdownControl.vue'
import PanelSection from '@/components/ui/primitives/PanelSection.vue'
import { useTerritoryData } from '@/composables/useTerritoryData'
import { useViewState } from '@/composables/useViewState'
import { zoneNumber } from '@/core/zones'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'

const { t } = useI18n()
const { territories } = useTerritoryData()
const { isFreeWorldMode } = useViewState()
const compositionStore = useCompositionStore()
const entriesStore = useCompositionEntriesStore()
const presetDefaults = usePresetDefaultsStore()

const NO_MAIN_MAP = 'none'

// By number of zone, an order that the choice of the main map keeps
const mainMapOptions = computed(() => [
  { value: NO_MAIN_MAP, label: t('zones.mainMap.none') },
  ...[...territories.value]
    .sort((a, b) => zoneNumber(a.code) - zoneNumber(b.code))
    .map(({ code, name }) => ({ value: code, label: name })),
])

const mainMap = computed(() => entriesStore.entries.find(({ traced }) => traced)?.code ?? NO_MAIN_MAP)

function chooseMainMap(value: string) {
  compositionStore.recomposeProposal({ mainMap: value === NO_MAIN_MAP ? null : value as TerritoryCode })
}
</script>

<template>
  <PanelSection
    v-if="presetDefaults.proposal"
    :title="t('proposal.title')"
  >
    <template #action>
      <button
        v-if="compositionStore.differsFromReference"
        type="button"
        class="btn btn-ghost btn-xs"
        @click="compositionStore.resetTransforms"
      >
        <i
          class="ri-restart-line"
          aria-hidden="true"
        />
        {{ t('proposal.reset') }}
      </button>
    </template>
    <DropdownControl
      v-if="isFreeWorldMode"
      :model-value="mainMap"
      :label="t('zones.mainMap.label')"
      :options="mainMapOptions"
      icon="ri-map-2-line"
      :disabled="compositionStore.differsFromReference"
      @update:model-value="chooseMainMap"
    />
    <ProposalOptionsControls
      :arrangement="presetDefaults.proposal.arrangement"
      :scale-mode="presetDefaults.proposal.scaleMode"
      :disabled="compositionStore.differsFromReference"
      @update:arrangement="compositionStore.recomposeProposal({ arrangement: $event })"
      @update:scale-mode="compositionStore.recomposeProposal({ scaleMode: $event })"
    />
    <p
      v-if="compositionStore.differsFromReference"
      class="text-xs text-base-content/70"
    >
      {{ t('proposal.adjusted') }}
    </p>
  </PanelSection>
</template>
