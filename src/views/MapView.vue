<script setup lang="ts">
import { breakpointsTailwind, useBreakpoints, useElementSize } from '@vueuse/core'
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AtlasConfigSection from '@/components/configuration/AtlasConfigSection.vue'
import BuiltInCompositeControls from '@/components/configuration/BuiltInCompositeControls.vue'
import CompositeCustomControls from '@/components/configuration/CompositeCustomControls.vue'
import CompositionLossDialog from '@/components/configuration/CompositionLossDialog.vue'
import DisplayOptionsSection from '@/components/configuration/DisplayOptionsSection.vue'
import ProposalControls from '@/components/configuration/ProposalControls.vue'
import SplitControls from '@/components/configuration/SplitControls.vue'
import TerritorySelectionSection from '@/components/configuration/TerritorySelectionSection.vue'
import UnifiedControls from '@/components/configuration/UnifiedControls.vue'
import MapRenderer from '@/components/MapRenderer.vue'
import MainLayout from '@/components/ui/layout/MainLayout.vue'
import CardContainer from '@/components/ui/primitives/CardContainer.vue'
import ShareButton from '@/components/ui/settings/ShareButton.vue'
import SplitView from '@/components/views/SplitView.vue'
import UnifiedView from '@/components/views/UnifiedView.vue'
import ZoneBoundsForm from '@/components/zones/ZoneBoundsForm.vue'
import ZoneDrawingMap from '@/components/zones/ZoneDrawingMap.vue'
import { useCompositionLossGuard } from '@/composables/useCompositionLossGuard'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import { useTabList } from '@/composables/useTabList'
import { useUrlState } from '@/composables/useUrlState'
import { useViewState } from '@/composables/useViewState'
import { BASEMAP_SOURCE_DEFINITIONS } from '@/core/basemap'
import { useAppStore } from '@/stores/app'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useUIStore } from '@/stores/ui'
import { useViewStore } from '@/stores/view'

const { t } = useI18n()

const appStore = useAppStore()
const atlasStore = useAtlasStore()
const viewStore = useViewStore()
const uiStore = useUIStore()

const basemapSource = computed(() => uiStore.basemap === 'none' ? null : BASEMAP_SOURCE_DEFINITIONS[uiStore.basemap])
const compositionStore = useCompositionStore()

const { readSharedLink } = useUrlState()
const {
  isCompositeCustomMode,
  isCompositeExistingMode,
  isSplitMode,
  isUnifiedMode,
  isFreeWorldMode,
  viewOrchestration,
} = useViewState()

const controlPanelTransition = { name: 'fade', mode: 'out-in' } as const
const contentKey = computed(() => `${atlasStore.selectedAtlasId}-${viewStore.viewMode}`)

const { hasSelectedTerritory } = useSelectedTerritory()

const isBelowLg = useBreakpoints(breakpointsTailwind).smaller('lg')
const pinsMap = computed(() => !isSplitMode.value)
const mapCard = useTemplateRef<InstanceType<typeof CardContainer>>('mapCard')
const settingsCard = useTemplateRef<InstanceType<typeof CardContainer>>('settingsCard')
const { height: mapCardHeight } = useElementSize(mapCard, undefined, { box: 'border-box' })
const settingsCardStyle = computed(() => isBelowLg.value && pinsMap.value
  ? { scrollMarginTop: `${mapCardHeight.value}px` }
  : undefined)

watch(hasSelectedTerritory, async (selected) => {
  if (!selected || !isBelowLg.value || !pinsMap.value) {
    return
  }
  await nextTick()
  ;(settingsCard.value?.$el as HTMLElement | undefined)?.scrollIntoView({ behavior: 'smooth' })
})

onMounted(() => compositionStore.startMapView(readSharedLink()))

// The map view clears the composition at each mount
useCompositionLossGuard().guardPage(() => t('zones.loss.leavePage'))

// In the custom composite, the tab Zones shows the world to trace a zone on, the tab Composition the map of the composite.
// Each opening of an empty free world shows Zones; tracing a zone keeps the tab
const MAP_TABS = ['zones', 'composition'] as const
type MapTab = typeof MAP_TABS[number]
const entriesStore = useCompositionEntriesStore()
const chosenMapTab = ref<MapTab>('composition')
watch([contentKey, isFreeWorldMode, () => entriesStore.zoneCodes.length], ([key, freeWorld, zoneCount], previous) => {
  if (freeWorld && zoneCount === 0) {
    chosenMapTab.value = 'zones'
  }
  else if (key !== previous?.[0]) {
    chosenMapTab.value = 'composition'
  }
}, { immediate: true })
const mapTab = computed<MapTab>(() => isCompositeCustomMode.value ? chosenMapTab.value : 'composition')
const { tabId, panelId, onTabKeydown } = useTabList(useTemplateRef<HTMLButtonElement[]>('mapTabButtons'), computed(() => MAP_TABS), mapTab, (tab) => {
  chosenMapTab.value = tab
})

function traceZone(box: Parameters<typeof compositionStore.addZone>[0]) {
  compositionStore.addZone(box)
}
</script>

<template>
  <MainLayout :pin-main-content="pinsMap">
    <template #main-content>
      <CardContainer
        ref="mapCard"
        class="flex-1 min-w-0"
      >
        <template #header>
          <AtlasConfigSection>
            <template #actions>
              <ShareButton />
            </template>
          </AtlasConfigSection>
          <DisplayOptionsSection class="mt-3" />
        </template>
        <div class="main-content-wrapper relative flex h-full w-full flex-col gap-1 max-lg:h-auto">
          <div
            v-if="isCompositeCustomMode"
            role="tablist"
            class="tabs tabs-border tabs-sm flex-none"
          >
            <button
              v-for="tab in MAP_TABS"
              :id="tabId(tab)"
              ref="mapTabButtons"
              :key="tab"
              type="button"
              role="tab"
              class="tab"
              :class="{ 'tab-active': mapTab === tab }"
              :aria-selected="mapTab === tab"
              :aria-controls="panelId(tab)"
              :tabindex="mapTab === tab ? 0 : -1"
              @click="chosenMapTab = tab"
              @keydown="onTabKeydown"
            >
              {{ t(`zones.tabs.${tab}`) }}
            </button>
          </div>
          <div
            v-if="mapTab === 'zones'"
            :id="panelId('zones')"
            role="tabpanel"
            :aria-labelledby="tabId('zones')"
            class="flex min-h-0 flex-1 flex-col gap-3 max-lg:min-h-96"
          >
            <ZoneDrawingMap @draw="traceZone" />
            <ZoneBoundsForm
              :disabled="compositionStore.zoneTracingDisabled"
              @add="traceZone"
            />
          </div>
          <Transition
            v-else
            name="fade"
            mode="out-in"
          >
            <div
              :id="isCompositeCustomMode ? panelId('composition') : undefined"
              :key="contentKey"
              :role="isCompositeCustomMode ? 'tabpanel' : undefined"
              :aria-labelledby="isCompositeCustomMode ? tabId('composition') : undefined"
              class="relative min-h-0 flex-1"
            >
              <SplitView v-if="viewOrchestration.shouldShowSplitView.value" />

              <MapRenderer
                v-else-if="viewOrchestration.shouldShowCompositeRenderer.value"
                mode="composite"
              />

              <UnifiedView v-else-if="viewOrchestration.shouldShowUnifiedView.value" />
            </div>
          </Transition>

          <!-- The line of the attribution stays without a basemap, so that choosing one leaves the map in place -->
          <div class="mt-auto min-h-lh text-xs text-base-content/70 lg:text-right">
            <details
              v-if="basemapSource"
              class="relative"
            >
              <summary class="flex cursor-pointer list-none items-center justify-end gap-1 hover:text-base-content max-lg:justify-start [&::-webkit-details-marker]:hidden">
                {{ basemapSource.attributionSummary }}
                <i
                  class="ri-information-line"
                  aria-hidden="true"
                />
              </summary>
              <p class="map-note inset-x-0 bottom-full z-10 mb-1 bg-base-100 py-0.5 text-left">
                {{ basemapSource.attribution }}
              </p>
            </details>
          </div>

          <Transition name="fade">
            <div
              v-if="!isSplitMode && (appStore.showSkeleton || appStore.showSkeletonForViewSwitch)"
              class="absolute inset-0 z-20 rounded-sm border border-base-300 bg-base-100"
            >
              <div class="skeleton rounded-none h-full w-full opacity-50" />
            </div>
          </Transition>
        </div>
      </CardContainer>
    </template>
    <template #right-sidebar>
      <CompositionLossDialog />
      <CardContainer
        v-show="viewOrchestration.shouldShowRightSidebar.value"
        ref="settingsCard"
        class="flex-1 min-w-0"
        :style="settingsCardStyle"
        :title="t('settings.projectionConfigTitle')"
        icon="ri-settings-4-line"
      >
        <ProposalControls
          v-if="isCompositeCustomMode"
          v-show="!hasSelectedTerritory"
          class="mb-6"
        />
        <TerritorySelectionSection
          v-if="viewOrchestration.shouldShowTerritorySelection.value"
          v-show="!hasSelectedTerritory"
          class="mb-6"
        />
        <div class="control-panel-container">
          <Transition v-bind="controlPanelTransition">
            <div :key="contentKey">
              <CompositeCustomControls
                v-if="isCompositeCustomMode"
              />
              <UnifiedControls
                v-else-if="isUnifiedMode"
              />
              <SplitControls
                v-else-if="isSplitMode"
              />
              <BuiltInCompositeControls
                v-else-if="isCompositeExistingMode"
              />
            </div>
          </Transition>
        </div>
      </CardContainer>
    </template>
  </MainLayout>
</template>

<style scoped>
.control-panel-container {
  position: relative;
}

.control-panel-container :deep(.fade-leave-active) {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
}

.main-content-wrapper :deep(.fade-leave-active) {
  position: absolute;
  inset: 0;
  z-index: 20;
}
</style>
