<script setup lang="ts">
import type { TerritoryCode } from '@/types/branded'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import NewCompositionModal from '@/components/configuration/NewCompositionModal.vue'
import ProposalOptionsControls from '@/components/configuration/ProposalOptionsControls.vue'
import DropdownControl from '@/components/ui/forms/DropdownControl.vue'
import { useTerritoryTransforms } from '@/composables/useTerritoryTransforms'
import { useViewState } from '@/composables/useViewState'
import { zoneNumber } from '@/core/zones'
import { useAppStore } from '@/stores/app'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'

const { t } = useI18n()
const { territories, differsFromReference } = useTerritoryTransforms()
const { isFreeWorldMode } = useViewState()
const appStore = useAppStore()
const compositionStore = useCompositionStore()
const entriesStore = useCompositionEntriesStore()
const presetDefaults = usePresetDefaultsStore()

const showNewComposition = ref(false)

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
  <div class="flex flex-col gap-3">
    <button
      v-if="!isFreeWorldMode"
      type="button"
      class="btn btn-soft btn-primary btn-sm w-full"
      :disabled="appStore.showSkeleton"
      @click="showNewComposition = true"
    >
      <i class="ri-add-line" />
      {{ t('proposal.newComposition') }}
    </button>

    <template v-if="presetDefaults.proposal">
      <DropdownControl
        v-if="isFreeWorldMode"
        :model-value="mainMap"
        :label="t('zones.mainMap.label')"
        :options="mainMapOptions"
        icon="ri-map-2-line"
        :disabled="differsFromReference"
        @update:model-value="chooseMainMap"
      />
      <ProposalOptionsControls
        :arrangement="presetDefaults.proposal.arrangement"
        :scale-mode="presetDefaults.proposal.scaleMode"
        :disabled="differsFromReference"
        @update:arrangement="compositionStore.recomposeProposal({ arrangement: $event })"
        @update:scale-mode="compositionStore.recomposeProposal({ scaleMode: $event })"
      />
      <p
        v-if="differsFromReference"
        class="text-xs text-base-content/70"
      >
        {{ t('proposal.adjusted') }}
      </p>
    </template>

    <NewCompositionModal v-model="showNewComposition" />
  </div>
</template>
