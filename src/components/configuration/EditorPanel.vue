<script setup lang="ts">
import type { EditorStep } from '@/composables/useEditorStep'
import { ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import ProposalControls from '@/components/configuration/ProposalControls.vue'
import CompositeExportDialog from '@/components/ui/export/CompositeExportDialog.vue'
import ImportControls from '@/components/ui/import/ImportControls.vue'
import GlobalProjectionControls from '@/components/ui/parameters/GlobalProjectionControls.vue'
import TerritoriesControl from '@/components/ui/parameters/TerritoriesControl.vue'
import TerritorySetManager from '@/components/ui/parameters/TerritorySetManager.vue'
import PresetSelector from '@/components/ui/presets/PresetSelector.vue'
import Alert from '@/components/ui/primitives/Alert.vue'
import CardContainer from '@/components/ui/primitives/CardContainer.vue'
import PanelSection from '@/components/ui/primitives/PanelSection.vue'
import ShareButton from '@/components/ui/settings/ShareButton.vue'
import ZoneBoundsForm from '@/components/zones/ZoneBoundsForm.vue'
import ZoneList from '@/components/zones/ZoneList.vue'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import { useTerritoryTransforms } from '@/composables/useTerritoryTransforms'
import { useViewState } from '@/composables/useViewState'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'

defineProps<{ step: EditorStep }>()

const { t } = useI18n()
const atlasStore = useAtlasStore()
const compositionStore = useCompositionStore()
const { isFreeWorldMode } = useViewState()
const { hasSelectedTerritory } = useSelectedTerritory()
const { shouldShowEmptyState } = useTerritoryTransforms()

const showExport = ref(false)

const card = useTemplateRef<InstanceType<typeof CardContainer>>('card')

defineExpose({ focusTitle: () => card.value?.focusTitle() })
</script>

<template>
  <CardContainer
    ref="card"
    :title="t(`steps.${step}.title`)"
  >
    <div
      :key="atlasStore.selectedAtlasId"
      class="flex flex-col gap-8"
    >
      <template v-if="step === 'zones'">
        <TerritorySetManager v-if="!isFreeWorldMode" />
        <ZoneList>
          <ZoneBoundsForm
            :disabled="compositionStore.zoneTracingDisabled"
            @add="compositionStore.addZone($event)"
          />
        </ZoneList>
      </template>

      <template v-else-if="step === 'composition'">
        <ProposalControls v-show="!hasSelectedTerritory" />
        <div
          v-show="!hasSelectedTerritory"
          class="flex flex-col gap-3"
        >
          <PresetSelector v-if="!isFreeWorldMode" />
          <ImportControls />
        </div>
        <GlobalProjectionControls v-show="!hasSelectedTerritory" />
        <Alert
          v-if="shouldShowEmptyState"
          type="info"
        >
          {{ isFreeWorldMode ? t('zones.empty') : t('territory.noOverseas') }}
        </Alert>
        <div v-else>
          <TerritoriesControl />
        </div>
      </template>

      <template v-else>
        <PanelSection :title="t('steps.export.file')">
          <p class="text-xs text-base-content/70">
            {{ t('steps.export.fileHint') }}
          </p>
          <button
            type="button"
            class="btn btn-neutral btn-sm self-start"
            @click="showExport = true"
          >
            <i
              class="ri-download-2-line"
              aria-hidden="true"
            />
            {{ t('actions.export') }}
          </button>
          <CompositeExportDialog v-model="showExport" />
        </PanelSection>
        <PanelSection :title="t('steps.export.link')">
          <p class="text-xs text-base-content/70">
            {{ t('steps.export.linkHint') }}
          </p>
          <ShareButton class="self-start" />
        </PanelSection>
      </template>
    </div>
  </CardContainer>
</template>
