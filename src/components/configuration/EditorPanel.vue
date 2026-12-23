<script setup lang="ts">
import type { EditorStep } from '@/composables/useEditorStep'
import { computed, ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import ProposalControls from '@/components/configuration/ProposalControls.vue'
import CompositeExportDialog from '@/components/ui/export/CompositeExportDialog.vue'
import GeoJsonExportButton from '@/components/ui/export/GeoJsonExportButton.vue'
import ImageExportButtons from '@/components/ui/export/ImageExportButtons.vue'
import GlobalProjectionControls from '@/components/ui/parameters/GlobalProjectionControls.vue'
import TerritoriesControl from '@/components/ui/parameters/TerritoriesControl.vue'
import TerritorySetManager from '@/components/ui/parameters/TerritorySetManager.vue'
import Alert from '@/components/ui/primitives/Alert.vue'
import CardContainer from '@/components/ui/primitives/CardContainer.vue'
import PanelSection from '@/components/ui/primitives/PanelSection.vue'
import ShareButton from '@/components/ui/settings/ShareButton.vue'
import ZoneBoundsForm from '@/components/zones/ZoneBoundsForm.vue'
import ZoneList from '@/components/zones/ZoneList.vue'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import { useTerritoryVisibility } from '@/composables/useTerritoryVisibility'
import { useViewState } from '@/composables/useViewState'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'

defineProps<{ step: Exclude<EditorStep, 'atlas'> }>()

const emit = defineEmits<{
  continue: []
}>()

const { t } = useI18n()
const atlasStore = useAtlasStore()
const compositionStore = useCompositionStore()
const entriesStore = useCompositionEntriesStore()
const { isFreeWorldMode } = useViewState()
const { hasSelectedTerritory } = useSelectedTerritory()
const { shouldShowEmptyState } = useTerritoryVisibility()
const hasTracedZones = computed(() => entriesStore.tracedZoneCodes.length > 0)

const showExport = ref(false)

const card = useTemplateRef<InstanceType<typeof CardContainer>>('card')

defineExpose({ focusTitle: () => card.value?.focusTitle() })
</script>

<template>
  <CardContainer
    ref="card"
    :title="t(`steps.${step}.title`)"
  >
    <!-- Inert during an opening, and disabled only once it has failed, so that the settings do not blink at each opening.
         daisyUI gives no disabled style to the buttons of a menu -->
    <fieldset
      :key="atlasStore.selectedAtlasId"
      class="flex min-w-0 flex-col gap-8 disabled:[&_.menu_button]:opacity-40"
      :inert="!compositionStore.isEditable"
      :disabled="compositionStore.hasOpeningFailed"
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
        <ProposalControls v-if="!hasSelectedTerritory" />
        <GlobalProjectionControls v-show="!hasSelectedTerritory" />
        <Alert
          v-if="shouldShowEmptyState"
          type="info"
        >
          {{ isFreeWorldMode ? t('zones.empty') : t('territory.empty') }}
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
            class="btn btn-primary btn-sm self-start"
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
        <PanelSection :title="t('steps.export.outlines')">
          <p class="text-xs text-base-content/70">
            {{ t('steps.export.outlinesHint') }}
          </p>
          <GeoJsonExportButton />
        </PanelSection>
        <PanelSection :title="t('steps.export.image')">
          <p class="text-xs text-base-content/70">
            {{ t('steps.export.imageHint') }}
          </p>
          <ImageExportButtons />
        </PanelSection>
        <PanelSection :title="t('steps.export.link')">
          <p class="text-xs text-base-content/70">
            {{ t('steps.export.linkHint') }}
          </p>
          <Alert
            v-if="hasTracedZones"
            type="warning"
            size="xs"
          >
            {{ t('share.withoutZones') }}
          </Alert>
          <ShareButton class="self-start" />
        </PanelSection>
      </template>
    </fieldset>
    <template
      v-if="step === 'zones'"
      #footer
    >
      <button
        type="button"
        class="btn btn-primary w-full"
        :disabled="shouldShowEmptyState || !compositionStore.isEditable"
        @click="emit('continue')"
      >
        {{ t('actions.continue') }}
        <i
          class="ri-arrow-right-line"
          aria-hidden="true"
        />
      </button>
    </template>
  </CardContainer>
</template>
