<script setup lang="ts">
import { computed, ref } from 'vue'

import { useI18n } from 'vue-i18n'
import LabelWithIcon from '@/components/ui/primitives/LabelWithIcon.vue'
import Modal from '@/components/ui/primitives/Modal.vue'
import { useActionCount } from '@/composables/useActionCount'
import { useErrorMessage } from '@/composables/useErrorMessage'
import { exportedFile } from '@/core/presets/composition-state'
import { ok } from '@/core/types/result'
import { useAtlasStore } from '@/stores/atlas'
import { useGeoDataStore } from '@/stores/geoData'
import { useTelemetryStore } from '@/stores/telemetry'
import { useUIStore } from '@/stores/ui'
import { downloadBlob } from '@/utils/download'
import { logger } from '@/utils/logger'

defineProps<Props>()

const emit = defineEmits<Emits>()

const debug = logger.vue.component

interface Props {
  modelValue: boolean
}

interface Emits {
  (e: 'update:modelValue', value: boolean): void
}

const { t } = useI18n()
const { errorMessage } = useErrorMessage()
const { countAction } = useActionCount()

const atlasStore = useAtlasStore()
const geoDataStore = useGeoDataStore()
const telemetryStore = useTelemetryStore()
const uiStore = useUIStore()

const showPreview = ref(false)

const exported = computed(() => {
  const configuration = geoDataStore.exportConfiguration()
  return configuration.ok ? ok(exportedFile(configuration.value)) : configuration
})

const exportContent = computed(() => exported.value.ok
  ? JSON.stringify(exported.value.value, null, 2)
  : `// ${errorMessage(exported.value.error)}`)

const fileName = computed(() => {
  const atlasId = atlasStore.selectedAtlasId || 'projection'
  return `${atlasId}-projection.json`
})

function close() {
  emit('update:modelValue', false)
}

function downloadFile() {
  if (!exported.value.ok) {
    uiStore.showErrorToast(exported.value.error, 5000)
    return
  }

  try {
    const content = exportContent.value
    downloadBlob(new Blob([content], { type: 'application/json;charset=utf-8' }), fileName.value)
    downloadSuccess()
    countAction({ name: 'map-exported', format: 'json', method: 'download' })
  }
  catch (error) {
    debug('Failed to download file: %o', error)
    telemetryStore.reportError(error)
    uiStore.showToast(t('export.downloadError'), 'error')
  }
}

async function copyToClipboard() {
  if (!exported.value.ok) {
    uiStore.showErrorToast(exported.value.error, 5000)
    return
  }

  try {
    await navigator.clipboard.writeText(exportContent.value)
    uiStore.showToast(t('export.copySuccess'), 'success')
    countAction({ name: 'map-exported', format: 'json', method: 'copy' })
  }
  catch (error) {
    debug('Failed to copy to clipboard: %o', error)
    uiStore.showToast(t('export.copyError'), 'error')
  }
}

function downloadSuccess() {
  uiStore.showToast(t('export.downloadSuccess'), 'success')
}
</script>

<template>
  <Modal
    :model-value="modelValue"
    :title="t('export.title')"
    icon="ri-file-download-line"
    max-width="2xl"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <!-- JSON Export Block -->
    <div class="mb-4 rounded-box bg-base-200 p-4">
      <!-- File info -->
      <div class="flex items-center justify-between mb-2">
        <div class="flex items-center gap-2">
          <i class="ri-file-code-line text-lg" />
          <span class="font-medium">{{ fileName }}</span>
        </div>
      </div>

      <p class="text-sm text-base-content/70">
        {{ t('export.jsonDescription') }}
      </p>
      <!-- Action buttons -->
      <div class="flex flex-col gap-2 mt-4 sm:flex-row">
        <button
          class="btn btn-sm gap-1 sm:flex-1"
          @click="showPreview = !showPreview"
        >
          <i :class="showPreview ? 'ri-eye-off-line' : 'ri-eye-line'" />
          {{ showPreview ? t('export.hidePreview') : t('export.showPreview') }}
        </button>
        <button
          class="btn btn-sm gap-1 sm:flex-1"
          @click="copyToClipboard"
        >
          <i class="ri-file-copy-line" />
          {{ t('export.copyToClipboard') }}
        </button>
        <button
          class="btn btn-sm btn-primary gap-1 sm:flex-1"
          @click="downloadFile"
        >
          <i class="ri-download-line" />
          {{ t('export.downloadFile') }}
        </button>
      </div>
      <!-- Preview (collapsible) -->
      <div
        v-if="showPreview"
        class="mt-3"
      >
        <div class="mockup-code max-h-72 overflow-auto">
          <pre class="px-6 py-4 text-xs"><code>{{ exportContent }}</code></pre>
        </div>
      </div>
    </div>

    <!-- Usage documentation section -->
    <div>
      <LabelWithIcon
        size="sm"
        icon="ri-book-open-line"
      >
        {{ t('export.howToUse') }}
      </LabelWithIcon>
      <p class="text-sm text-base-content/70 mb-3">
        {{ t('export.usageDescription') }}
      </p>

      <!-- Documentation links -->
      <div class="flex flex-col gap-2">
        <a
          href="https://www.npmjs.com/package/@atlas-composer/projection-loader"
          target="_blank"
          rel="noopener noreferrer"
          class="link link-primary gap-2 justify-start"
        >
          <i class="ri-npmjs-line text-lg" />
          {{ t('export.npmPackage') }}
          <i class="ri-external-link-line ml-auto" />
        </a>
        <a
          href="https://observablehq.com/@shallowred/atlas-composer"
          target="_blank"
          rel="noopener noreferrer"
          class="link link-primary gap-2 justify-start"
        >
          <i class="ri-line-chart-line text-lg" />
          {{ t('export.observableNotebook') }}
          <i class="ri-external-link-line ml-auto" />
        </a>
      </div>
    </div>

    <!-- Actions -->
    <template #actions>
      <button
        class="btn btn-ghost gap-2"
        @click="close"
      >
        {{ t('actions.close') }}
      </button>
    </template>
  </Modal>
</template>
