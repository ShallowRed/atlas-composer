<script setup lang="ts">
import type { MapImageFormat } from '@/composables/useMapImageExport'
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

async function download(format: MapImageFormat) {
  try {
    if (!await downloadMapImage(format)) {
      uiStore.showToast(t('steps.export.imageMissing'), 'error')
    }
  }
  catch (error) {
    debug('Failed to export the map as %s: %o', format, error)
    telemetryStore.reportError(error)
    uiStore.showToast(t('export.downloadError'), 'error')
  }
}
</script>

<template>
  <div class="flex flex-wrap gap-2">
    <button
      type="button"
      class="btn btn-sm"
      @click="download('svg')"
    >
      <i
        class="ri-download-2-line"
        aria-hidden="true"
      />
      {{ t('steps.export.downloadSvg') }}
    </button>
    <button
      type="button"
      class="btn btn-sm"
      @click="download('png')"
    >
      <i
        class="ri-download-2-line"
        aria-hidden="true"
      />
      {{ t('steps.export.downloadPng') }}
    </button>
  </div>
</template>
