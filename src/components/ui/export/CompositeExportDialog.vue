<script setup lang="ts">
import type { JsonTokenKind } from '@/utils/json-tokens'
import { computed, ref, useId, watch } from 'vue'

import { useI18n } from 'vue-i18n'
import Alert from '@/components/ui/primitives/Alert.vue'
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
import { tokenizeJson } from '@/utils/json-tokens'
import { logger } from '@/utils/logger'

const props = defineProps<Props>()

const emit = defineEmits<Emits>()

const debug = logger.vue.component

interface Props {
  modelValue: boolean
}

interface Emits {
  (e: 'update:modelValue', value: boolean): void
}

const { t, locale } = useI18n()
const { errorMessage } = useErrorMessage()
const { countAction } = useActionCount()

const atlasStore = useAtlasStore()
const geoDataStore = useGeoDataStore()
const telemetryStore = useTelemetryStore()
const uiStore = useUIStore()

const showPreview = ref(false)
const previewId = useId()

watch(() => props.modelValue, (open) => {
  if (!open) {
    showPreview.value = false
  }
})

const exported = computed(() => {
  const configuration = geoDataStore.exportConfiguration()
  return configuration.ok ? ok(exportedFile(configuration.value)) : configuration
})

const exportContent = computed(() => exported.value.ok
  ? JSON.stringify(exported.value.value, null, 2)
  : `// ${errorMessage(exported.value.error)}`)

const jsonTokens = computed(() => showPreview.value && exported.value.ok
  ? tokenizeJson(exportContent.value)
  : [])

const previewLineCount = computed(() => exportContent.value.split('\n').length)

const formattedPreviewSize = computed(() => {
  const kilobytes = new TextEncoder().encode(exportContent.value).byteLength / 1024
  return new Intl.NumberFormat(locale.value, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(kilobytes)
})

const TOKEN_CLASSES: Record<Exclude<JsonTokenKind, 'whitespace'>, string> = {
  key: 'json-key',
  string: 'json-string',
  number: 'json-number',
  boolean: 'json-keyword',
  null: 'json-keyword',
  punctuation: 'json-punctuation',
}

function tokenClass(kind: JsonTokenKind): string | undefined {
  return kind === 'whitespace' ? undefined : TOKEN_CLASSES[kind]
}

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
      <div class="mb-2 flex items-center justify-between">
        <div class="flex items-center gap-2">
          <i
            class="ri-file-code-line text-lg"
            aria-hidden="true"
          />
          <span class="font-medium">{{ fileName }}</span>
        </div>
      </div>

      <p class="text-sm text-base-content/70">
        {{ t('export.jsonDescription') }}
      </p>

      <Alert
        v-if="!exported.ok"
        type="error"
        size="sm"
        class="mt-3"
      >
        {{ errorMessage(exported.error) }}
      </Alert>

      <!-- Action buttons -->
      <div class="mt-4 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          class="btn btn-sm gap-1 sm:flex-1"
          :disabled="!exported.ok"
          :aria-expanded="showPreview"
          :aria-controls="previewId"
          @click="showPreview = !showPreview"
        >
          <i
            :class="showPreview ? 'ri-eye-off-line' : 'ri-eye-line'"
            aria-hidden="true"
          />
          {{ showPreview ? t('export.hidePreview') : t('export.showPreview') }}
        </button>
        <button
          type="button"
          class="btn btn-sm gap-1 sm:flex-1"
          :disabled="!exported.ok"
          @click="copyToClipboard"
        >
          <i
            class="ri-file-copy-line"
            aria-hidden="true"
          />
          {{ t('export.copyToClipboard') }}
        </button>
        <button
          type="button"
          class="btn btn-sm btn-primary gap-1 sm:flex-1"
          :disabled="!exported.ok"
          @click="downloadFile"
        >
          <i
            class="ri-download-line"
            aria-hidden="true"
          />
          {{ t('export.downloadFile') }}
        </button>
      </div>
      <!-- Preview (collapsible) -->
      <div
        v-if="showPreview && exported.ok"
        :id="previewId"
        class="mt-3 overflow-hidden rounded-field border-(length:--border) border-base-300 bg-base-100"
      >
        <div class="flex items-center justify-between border-b-(length:--border) border-base-300 bg-base-200/60 px-3 py-1.5 text-xs text-base-content/70 tabular-nums">
          <span>
            <span class="font-medium text-base-content">JSON</span>
            · {{ t('export.previewLines', previewLineCount) }}
            · {{ formattedPreviewSize }} {{ t('import.kb') }}
          </span>
        </div>
        <pre class="max-h-64 overflow-auto bg-base-100 p-3 font-mono text-xs leading-relaxed tabular-nums"><code><span
          v-for="(token, index) in jsonTokens"
          :key="index"
          :class="tokenClass(token.kind)"
        >{{ token.text }}</span></code></pre>
      </div>
    </div>

    <!-- Usage documentation section -->
    <div>
      <h3 class="mb-1 flex items-center gap-1.5 text-sm font-semibold">
        <i
          class="ri-book-open-line"
          aria-hidden="true"
        />
        {{ t('export.howToUse') }}
      </h3>
      <p class="mb-3 text-sm text-base-content/70">
        {{ t('export.usageDescription') }}
      </p>

      <!-- Documentation links -->
      <div class="flex flex-col gap-2">
        <a
          href="https://www.npmjs.com/package/@atlas-composer/projection-loader"
          target="_blank"
          rel="noopener noreferrer"
          class="link link-hover flex items-center gap-2 text-sm"
        >
          <i
            class="ri-npmjs-line text-lg"
            aria-hidden="true"
          />
          <span>{{ t('export.npmPackage') }}</span>
          <i
            class="ri-external-link-line ml-auto"
            aria-hidden="true"
          />
        </a>
        <a
          href="https://observablehq.com/@shallowred/atlas-composer"
          target="_blank"
          rel="noopener noreferrer"
          class="link link-hover flex items-center gap-2 text-sm"
        >
          <i
            class="ri-line-chart-line text-lg"
            aria-hidden="true"
          />
          <span>{{ t('export.observableNotebook') }}</span>
          <i
            class="ri-external-link-line ml-auto"
            aria-hidden="true"
          />
        </a>
      </div>
    </div>

    <!-- Actions -->
    <template #actions>
      <button
        type="button"
        class="btn btn-ghost"
        @click="close"
      >
        {{ t('actions.close') }}
      </button>
    </template>
  </Modal>
</template>

<style scoped>
.json-key {
  color: #116329;
}

.json-string {
  color: #0a3069;
}

.json-number {
  color: #0550ae;
}

.json-keyword {
  color: #cf222e;
}

.json-punctuation {
  color: #24292f;
}
</style>
