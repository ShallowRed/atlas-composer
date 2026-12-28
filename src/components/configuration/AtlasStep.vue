<script setup lang="ts">
import type { AtlasId } from '@/types/branded'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AtlasPicker from '@/components/configuration/AtlasPicker.vue'
import NewCompositionModal from '@/components/configuration/NewCompositionModal.vue'
import ImportModal from '@/components/ui/import/ImportModal.vue'
import PresetSelector from '@/components/ui/presets/PresetSelector.vue'
import CardContainer from '@/components/ui/primitives/CardContainer.vue'
import PanelSection from '@/components/ui/primitives/PanelSection.vue'
import { useCompositionLossGuard } from '@/composables/useCompositionLossGuard'
import { useCurrentAtlas } from '@/composables/useCurrentAtlas'
import { useViewState } from '@/composables/useViewState'
import { useAppStore } from '@/stores/app'
import { useCompositionStore } from '@/stores/composition'

const emit = defineEmits<{
  leave: []
}>()

const { t } = useI18n()
const { currentAtlasName } = useCurrentAtlas()
const { isFreeWorldMode } = useViewState()
const { confirmLoss } = useCompositionLossGuard()
const appStore = useAppStore()
const compositionStore = useCompositionStore()

const pickerOpen = ref(false)
const showImport = ref(false)
const showNewComposition = ref(false)
const loadingWorld = ref(false)

async function selectAtlas(atlasId: AtlasId) {
  if (await confirmLoss(t('zones.loss.openAtlas'))) {
    await compositionStore.selectAtlas(atlasId)
  }
}

// After a failure, the store opens the previous atlas again
async function openFreeWorld() {
  if (isFreeWorldMode.value || !await confirmLoss(t('zones.loss.openFreeWorld'))) {
    return
  }
  loadingWorld.value = true
  try {
    await compositionStore.openFreeWorld()
    if (isFreeWorldMode.value) {
      emit('leave')
    }
  }
  finally {
    loadingWorld.value = false
  }
}

const choices = computed(() => [
  {
    id: 'atlas',
    icon: 'ri-book-open-line',
    title: t('steps.atlas.atlas'),
    current: isFreeWorldMode.value ? undefined : currentAtlasName.value,
    detail: isFreeWorldMode.value ? t('start.pickAtlas') : t('steps.atlas.change'),
    chosen: !isFreeWorldMode.value,
    loading: appStore.showSkeleton && !isFreeWorldMode.value && !loadingWorld.value,
    opensDialog: true,
    inactiveClick: false,
    choose: () => { pickerOpen.value = true },
  },
  {
    id: 'world',
    icon: 'ri-earth-line',
    title: t('start.world'),
    detail: t('steps.atlas.worldHint'),
    chosen: isFreeWorldMode.value,
    loading: loadingWorld.value || (appStore.showSkeleton && isFreeWorldMode.value),
    opensDialog: false,
    inactiveClick: isFreeWorldMode.value,
    choose: openFreeWorld,
  },
  {
    id: 'file',
    icon: 'ri-upload-2-line',
    title: t('steps.atlas.file'),
    detail: t('steps.atlas.fileHint'),
    chosen: false,
    loading: false,
    opensDialog: true,
    inactiveClick: false,
    choose: () => { showImport.value = true },
  },
])
</script>

<template>
  <CardContainer class="min-w-0">
    <h2 class="sr-only">
      {{ t('steps.atlas.title') }}
    </h2>
    <div class="mx-auto flex w-full max-w-4xl flex-col gap-8 py-2 lg:py-8">
      <PanelSection :title="t('steps.atlas.source')">
        <ul class="menu w-full gap-3 p-0 sm:grid sm:grid-cols-3">
          <li
            v-for="choice in choices"
            :key="choice.id"
          >
            <button
              type="button"
              class="flex h-full flex-col items-start gap-0.5 px-4 py-3 font-normal text-base-content! focus-visible:outline-offset-2!"
              :class="[
                choice.chosen ? 'inset-ring-2 inset-ring-primary' : 'inset-ring inset-ring-base-content/20',
                { 'cursor-default': choice.inactiveClick },
              ]"
              :aria-current="choice.chosen ? 'true' : undefined"
              :aria-haspopup="choice.opensDialog ? 'dialog' : undefined"
              @click="choice.choose"
            >
              <span class="flex items-center gap-1 font-semibold">
                <i
                  :class="choice.icon"
                  aria-hidden="true"
                />
                {{ choice.title }}
                <span
                  v-if="choice.loading"
                  role="status"
                  class="inline-flex items-center"
                >
                  <span
                    class="loading loading-spinner loading-xs"
                    aria-hidden="true"
                  />
                  <span class="sr-only">{{ t('actions.loading') }}</span>
                </span>
              </span>
              <span>
                <template v-if="choice.current">{{ choice.current }} · </template>
                <span class="text-base-content/70">{{ choice.detail }}</span>
              </span>
            </button>
          </li>
        </ul>
      </PanelSection>

      <PanelSection
        v-if="!isFreeWorldMode"
        :title="t('steps.atlas.layout')"
      >
        <fieldset
          class="grid min-w-0 items-start gap-3 sm:grid-cols-2"
          :disabled="appStore.showSkeleton || !compositionStore.isEditable"
        >
          <PresetSelector hide-label />
          <button
            type="button"
            class="btn btn-sm"
            @click="showNewComposition = true"
          >
            {{ t('proposal.newComposition') }}
          </button>
        </fieldset>
      </PanelSection>

      <div class="flex justify-end">
        <button
          type="button"
          class="btn btn-primary"
          :disabled="appStore.showSkeleton"
          @click="emit('leave')"
        >
          {{ t('steps.atlas.continue') }}
          <i
            class="ri-arrow-right-line"
            aria-hidden="true"
          />
        </button>
      </div>
    </div>

    <AtlasPicker
      v-model:open="pickerOpen"
      @choose="selectAtlas($event)"
    />
    <ImportModal
      v-model="showImport"
      @imported="emit('leave')"
    />
    <NewCompositionModal
      v-model="showNewComposition"
      @composed="emit('leave')"
    />
  </CardContainer>
</template>
