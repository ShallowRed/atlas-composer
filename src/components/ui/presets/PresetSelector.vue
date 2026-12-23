<script setup lang="ts">
import type { PresetApplicationError } from '@/core/types/errors'
import type { PresetId } from '@/types/branded'

import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import DropdownControl from '@/components/ui/forms/DropdownControl.vue'
import Alert from '@/components/ui/primitives/Alert.vue'
import { useCompositionLossGuard } from '@/composables/useCompositionLossGuard'
import { useErrorMessage } from '@/composables/useErrorMessage'
import { useLocalizedName } from '@/composables/useLocalizedName'
import { getAtlasPresets } from '@/core/atlases/registry'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import { logger } from '@/utils/logger'

defineProps<{ hideLabel?: boolean }>()
const debug = logger.vue.component
const { t } = useI18n()
const { confirmLoss } = useCompositionLossGuard()
const { localize } = useLocalizedName()
const { errorMessage } = useErrorMessage()
const atlasStore = useAtlasStore()
const compositionStore = useCompositionStore()
const presetDefaults = usePresetDefaultsStore()

const isLoading = ref(false)
const loadError = ref<PresetApplicationError | null>(null)

watch(() => atlasStore.selectedAtlasId, () => {
  loadError.value = null
})

const presetOptions = computed(() => getAtlasPresets(atlasStore.selectedAtlasId).map(preset => ({
  value: preset.id,
  label: localize(preset.name),
})))

const currentPreset = computed({
  get: () => presetDefaults.presetId ?? '',
  set: async (presetId: PresetId) => {
    if (!presetId || isLoading.value)
      return
    if (!await confirmLoss(t('zones.loss.applyPreset')))
      return

    isLoading.value = true
    loadError.value = null

    try {
      debug('Loading preset: %s', presetId)

      const result = await compositionStore.loadPreset({ presetId })

      if (!result.ok) {
        loadError.value = result.error
        debug('Failed to load preset: %o', result.error)
        return
      }

      debug('Successfully loaded preset: %s', presetId)
    }
    finally {
      isLoading.value = false
    }
  },
})
</script>

<template>
  <div class="space-y-2">
    <DropdownControl
      v-model="currentPreset"
      :label="t('presets.label')"
      :hide-label="hideLabel"
      :options="presetOptions"
      icon="ri-layout-grid-line"
      :disabled="isLoading || presetOptions.length === 0"
    />

    <div
      v-if="isLoading"
      role="status"
      class="flex items-center gap-2 text-sm text-base-content/70"
    >
      <span
        class="loading loading-spinner loading-xs"
        aria-hidden="true"
      />
      <span>{{ t('presets.loading') }}</span>
    </div>

    <Alert
      v-if="loadError"
      type="error"
      size="xs"
    >
      {{ errorMessage(loadError) }}
    </Alert>
  </div>
</template>
