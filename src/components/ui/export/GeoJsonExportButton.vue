<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Alert from '@/components/ui/primitives/Alert.vue'
import { useActionCount } from '@/composables/useActionCount'
import { useGeoDataStore } from '@/stores/geoData'
import { useTelemetryStore } from '@/stores/telemetry'
import { useUIStore } from '@/stores/ui'
import { downloadBlob } from '@/utils/download'
import { logger } from '@/utils/logger'

const debug = logger.vue.component

const { t } = useI18n()
const { countAction } = useActionCount()
const geoDataStore = useGeoDataStore()
const telemetryStore = useTelemetryStore()
const uiStore = useUIStore()

const isExporting = ref(false)
const hasPageCoordinates = ref(false)

async function download() {
  if (isExporting.value) {
    return
  }
  isExporting.value = true
  hasPageCoordinates.value = false
  try {
    const exported = await geoDataStore.exportGeoJson()
    if (!exported.ok) {
      uiStore.showErrorToast(exported.error, 5000)
      return
    }
    const { content, fileName, coordinateSpace } = exported.value
    downloadBlob(new Blob([content], { type: 'application/geo+json' }), fileName)
    hasPageCoordinates.value = coordinateSpace === 'canvas'
    uiStore.showToast(t('export.downloadSuccess'), 'success')
    countAction({ name: 'map-exported', format: 'geojson', method: 'download' })
  }
  catch (error) {
    debug('Failed to export the territories as GeoJSON: %o', error)
    telemetryStore.reportError(error)
    uiStore.showToast(t('export.downloadError'), 'error')
  }
  finally {
    isExporting.value = false
  }
}
</script>

<template>
  <button
    type="button"
    class="btn btn-sm self-start"
    :disabled="isExporting"
    :aria-busy="isExporting"
    @click="download"
  >
    <span
      v-if="isExporting"
      class="loading loading-spinner loading-xs"
      aria-hidden="true"
    />
    <i
      v-else
      class="ri-download-2-line"
      aria-hidden="true"
    />
    {{ t('steps.export.downloadGeoJson') }}
  </button>
  <Alert
    v-if="hasPageCoordinates"
    type="info"
    size="xs"
  >
    {{ t('steps.export.pageCoordinates') }}
  </Alert>
</template>
