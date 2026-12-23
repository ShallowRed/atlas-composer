<script setup lang="ts">
import type { MapImageFormat } from '@/composables/useMapImageExport'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMapImageExport } from '@/composables/useMapImageExport'
import { useTelemetryStore } from '@/stores/telemetry'
import { useUIStore } from '@/stores/ui'
import { logger } from '@/utils/logger'

const debug = logger.vue.component

const { t } = useI18n()
const telemetryStore = useTelemetryStore()
const uiStore = useUIStore()
const { downloadMapImage } = useMapImageExport()
const exporting = ref<MapImageFormat | null>(null)

async function download(format: MapImageFormat) {
  if (exporting.value !== null) {
    return
  }
  exporting.value = format
  try {
    if (await downloadMapImage(format)) {
      uiStore.showToast(t('export.downloadSuccess'), 'success')
    }
    else {
      uiStore.showToast(t('steps.export.imageMissing'), 'error')
    }
  }
  catch (error) {
    debug('Failed to export the map as %s: %o', format, error)
    telemetryStore.reportError(error)
    uiStore.showToast(t('export.downloadError'), 'error')
  }
  finally {
    exporting.value = null
  }
}
</script>

<template>
  <div class="flex flex-wrap gap-2">
    <button
      type="button"
      class="btn btn-sm"
      :disabled="exporting !== null"
      :aria-busy="exporting === 'svg'"
      @click="download('svg')"
    >
      <span
        v-if="exporting === 'svg'"
        class="loading loading-spinner loading-xs"
        aria-hidden="true"
      />
      <i
        v-else
        class="ri-download-2-line"
        aria-hidden="true"
      />
      {{ t('steps.export.downloadSvg') }}
    </button>
    <button
      type="button"
      class="btn btn-sm"
      :disabled="exporting !== null"
      :aria-busy="exporting === 'png'"
      @click="download('png')"
    >
      <span
        v-if="exporting === 'png'"
        class="loading loading-spinner loading-xs"
        aria-hidden="true"
      />
      <i
        v-else
        class="ri-download-2-line"
        aria-hidden="true"
      />
      {{ t('steps.export.downloadPng') }}
    </button>
  </div>
</template>
