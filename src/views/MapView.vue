<script setup lang="ts">
import { breakpointsTailwind, onClickOutside, useActiveElement, useBreakpoints, useElementSize, useMediaQuery } from '@vueuse/core'
import { computed, nextTick, onMounted, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import AtlasStep from '@/components/configuration/AtlasStep.vue'
import CompositionLossDialog from '@/components/configuration/CompositionLossDialog.vue'
import DisplayOptionsSection from '@/components/configuration/DisplayOptionsSection.vue'
import EditorPanel from '@/components/configuration/EditorPanel.vue'
import HistoryControls from '@/components/configuration/HistoryControls.vue'
import SavedCompositionDialog from '@/components/configuration/SavedCompositionDialog.vue'
import StepNav from '@/components/configuration/StepNav.vue'
import MapRenderer from '@/components/MapRenderer.vue'
import MainLayout from '@/components/ui/layout/MainLayout.vue'
import CardContainer from '@/components/ui/primitives/CardContainer.vue'
import ZoneDrawingMap from '@/components/zones/ZoneDrawingMap.vue'
import { useCompositionHistory } from '@/composables/useCompositionHistory'
import { useCompositionLossGuard } from '@/composables/useCompositionLossGuard'
import { useEditorStep } from '@/composables/useEditorStep'
import { useSavedComposition } from '@/composables/useSavedComposition'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import { useUrlState } from '@/composables/useUrlState'
import { mapAttribution, mapAttributionSummary } from '@/core/view'
import { useAppStore } from '@/stores/app'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'
import { useGeoDataStore } from '@/stores/geoData'
import { useUIStore } from '@/stores/ui'

const { t } = useI18n()
const appStore = useAppStore()
const atlasStore = useAtlasStore()
const geoDataStore = useGeoDataStore()
const uiStore = useUIStore()

const drawnLayers = computed(() => ({ basemaps: uiStore.basemap === 'none' ? [] : [uiStore.basemap], outlines: uiStore.drawsOutlines }))
const compositionStore = useCompositionStore()

const route = useRoute()
const { openFromAddress, openChangedAddress } = useUrlState()

const contentKey = computed(() => atlasStore.selectedAtlasId)

const { hasSelectedTerritory } = useSelectedTerritory()

const isBelowLg = useBreakpoints(breakpointsTailwind).smaller('lg')
// The page scrolls under the map, which stays in view: the history buttons go over it, except in landscape, where the map can be taller than the screen
const isPortrait = useMediaQuery('(orientation: portrait)')
const isHistoryOverMap = computed(() => isBelowLg.value && isPortrait.value)
const mapCard = useTemplateRef<InstanceType<typeof CardContainer>>('mapCard')
const panel = useTemplateRef<InstanceType<typeof EditorPanel>>('panel')
const attributionDetails = useTemplateRef<HTMLDetailsElement>('attributionDetails')
const attributionSummary = useTemplateRef<HTMLElement>('attributionSummary')
const { height: mapCardHeight } = useElementSize(mapCard, undefined, { box: 'border-box' })
const panelStyle = computed(() => isBelowLg.value && isPortrait.value
  ? { scrollMarginTop: `${mapCardHeight.value}px` }
  : undefined)

function closeAttribution(returnFocus = false) {
  if (attributionDetails.value?.open) {
    attributionDetails.value.open = false
    if (returnFocus) {
      attributionSummary.value?.focus()
    }
  }
}

onClickOutside(attributionDetails, () => closeAttribution(false))

watch(hasSelectedTerritory, async (selected) => {
  if (!selected || !isBelowLg.value) {
    return
  }
  await nextTick()
  ;(panel.value?.$el as HTMLElement | undefined)?.scrollIntoView({ behavior: 'smooth' })
})

onMounted(openFromAddress)
watch(() => route.hash, openChangedAddress)

// The message of a failed opening has its own button, and the empty map takes it once the person closes the message
const canRetryHere = computed(() => compositionStore.hasOpeningFailed && geoDataStore.error === null)

function retryOpening() {
  panel.value?.focusTitle()
  void openFromAddress()
}

useSavedComposition()
useCompositionHistory()
useCompositionLossGuard().guardPage()

const { step, go, leaveAtlas } = useEditorStep()

// A change of step that removes the focused element gives the focus to the title of the panel
const activeElement = useActiveElement({ triggerOnRemoval: true })
watch(step, async () => {
  const focused = activeElement.value
  await nextTick()
  if (focused && focused !== document.body && !focused.isConnected) {
    panel.value?.focusTitle()
  }
})
</script>

<template>
  <div class="editor-column flex min-h-0 flex-col">
    <h1 class="sr-only">
      {{ t('app.title') }}
    </h1>
    <div class="flex flex-none items-end justify-between md:gap-2">
      <StepNav
        class="min-w-0"
        :step="step"
        @select="go"
      />
      <HistoryControls
        v-if="!isHistoryOverMap || step === 'atlas'"
        class="flex-none self-center"
      />
    </div>
    <CompositionLossDialog />
    <SavedCompositionDialog />
    <!-- The map and the panel share one surface, whose top edge carries the lifted tabs of the steps -->
    <div class="-mt-(--border) flex min-h-0 flex-col rounded-box rounded-ss-none border-(length:--border) border-base-300 bg-base-100 lg:flex-1">
      <AtlasStep
        v-if="step === 'atlas'"
        class="min-h-0 lg:flex-1"
        @leave="leaveAtlas"
      />
      <MainLayout
        v-else
        class="lg:flex-1"
      >
        <template #main-content>
          <CardContainer
            ref="mapCard"
            class="flex-1 min-w-0"
          >
            <div class="main-content-wrapper relative flex h-full w-full flex-col gap-1 max-lg:h-auto">
              <div
                v-if="step === 'zones'"
                class="flex min-h-0 flex-1 flex-col max-lg:aspect-4/3 max-lg:flex-none"
              >
                <ZoneDrawingMap @draw="compositionStore.addZone($event)">
                  <template
                    v-if="isHistoryOverMap"
                    #corner
                  >
                    <HistoryControls over-map />
                  </template>
                </ZoneDrawingMap>
              </div>
              <Transition
                v-else
                name="fade"
                mode="out-in"
              >
                <div
                  :key="contentKey"
                  class="relative min-h-0 flex-1"
                >
                  <MapRenderer
                    :inert="!compositionStore.isEditable"
                    :editable="step !== 'export'"
                  />
                  <HistoryControls
                    v-if="isHistoryOverMap"
                    class="absolute bottom-2 right-2 z-10"
                    over-map
                  />
                  <button
                    v-if="canRetryHere"
                    type="button"
                    class="btn btn-sm absolute inset-0 z-10 m-auto w-fit"
                    @click="retryOpening"
                  >
                    {{ t('actions.retry') }}
                  </button>
                </div>
              </Transition>

              <!-- From lg, the attribution has its own line whatever its length, so that changing basemap or layer leaves the map in place; the map of the zones keeps the height of both lines -->
              <div
                class="relative mt-auto flex min-h-12 flex-wrap items-center gap-x-4 text-xs text-base-content/70"
                :class="{ 'max-lg:hidden': step === 'zones' }"
              >
                <template v-if="step !== 'zones'">
                  <DisplayOptionsSection>
                    <details
                      ref="attributionDetails"
                      class="min-w-0 lg:w-full"
                      @keydown.escape.stop="closeAttribution(true)"
                    >
                      <summary
                        ref="attributionSummary"
                        class="flex min-w-0 max-w-full cursor-pointer list-none items-center gap-1 rounded-field hover:text-base-content lg:ml-auto lg:w-fit [&::-webkit-details-marker]:hidden"
                      >
                        <span class="truncate">{{ mapAttributionSummary(drawnLayers) }}</span>
                        <i
                          class="ri-information-line shrink-0"
                          aria-hidden="true"
                        />
                      </summary>
                      <!-- Below lg, the text can be taller than the map, whose scroll container would cut it: it goes to the bottom of the screen -->
                      <p class="absolute inset-x-0 bottom-full z-10 mb-1 max-lg:fixed max-lg:inset-x-4 max-lg:bottom-4 max-lg:mb-0 rounded-field border-(length:--border) border-base-300 bg-base-100 px-2 py-1 text-left text-xs text-base-content shadow-sm">
                        {{ mapAttribution(drawnLayers) }}
                      </p>
                    </details>
                  </DisplayOptionsSection>
                </template>
              </div>

              <Transition name="fade">
                <div
                  v-if="appStore.showSkeleton"
                  class="absolute inset-0 z-20 bg-base-100"
                >
                  <div class="skeleton rounded-none h-full w-full opacity-50" />
                </div>
              </Transition>
            </div>
          </CardContainer>
        </template>
        <template #right-sidebar>
          <EditorPanel
            ref="panel"
            class="flex-1 min-w-0"
            :style="panelStyle"
            :step="step"
            @continue="go('composition')"
          />
        </template>
      </MainLayout>
    </div>
    <!-- The footer of the site is absent here, and a visitor who opens a shared link is counted from this page -->
    <RouterLink
      to="/privacy"
      class="link link-hover mt-2 self-end text-xs text-base-content/70"
    >
      {{ t('footer.privacy') }}
    </RouterLink>
  </div>
</template>

<style scoped>
.main-content-wrapper :deep(.fade-leave-active) {
  position: absolute;
  inset: 0;
  z-index: 20;
}
</style>
