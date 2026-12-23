<script setup lang="ts">
import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { ImportError } from '@/core/types/errors'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import Alert from '@/components/ui/primitives/Alert.vue'
import Modal from '@/components/ui/primitives/Modal.vue'
import PanelSection from '@/components/ui/primitives/PanelSection.vue'
import { useCompositionLossGuard } from '@/composables/useCompositionLossGuard'
import { useErrorMessage } from '@/composables/useErrorMessage'
import { useLocalizedName } from '@/composables/useLocalizedName'
import { useCompositionStore } from '@/stores/composition'
import { useGeoDataStore } from '@/stores/geoData'

defineProps<{
  modelValue: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  'imported': [config: CompositeProjectionConfig]
}>()

const { t, locale } = useI18n()
const { confirmLoss } = useCompositionLossGuard()
const compositionStore = useCompositionStore()
const geoDataStore = useGeoDataStore()
const { localize } = useLocalizedName()
const { errorMessages } = useErrorMessage()

const isDragging = ref(false)
const isProcessing = ref(false)
const selectedFile = ref<File | null>(null)
const importError = ref<ImportError | null>(null)
const importedConfig = ref<CompositeProjectionConfig | null>(null)

const canApply = computed(() => importedConfig.value && !importError.value && geoDataStore.canImport)

const formattedFileSize = computed(() => {
  if (!selectedFile.value) {
    return ''
  }
  return new Intl.NumberFormat(locale.value, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(selectedFile.value.size / 1024)
})

function handleFileSelect(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.files && input.files.length > 0) {
    const file = input.files[0]
    if (file) {
      processFile(file)
    }
  }
}

function handleDrop(event: DragEvent) {
  isDragging.value = false
  if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
    const file = event.dataTransfer.files[0]
    if (file) {
      processFile(file)
    }
  }
}

function handleDragOver(event: DragEvent) {
  event.preventDefault()
  isDragging.value = true
}

function handleDragLeave(event: DragEvent) {
  const currentTarget = event.currentTarget as HTMLElement | null
  const relatedTarget = event.relatedTarget as Node | null
  if (currentTarget && relatedTarget && currentTarget.contains(relatedTarget)) {
    return
  }
  isDragging.value = false
}

async function processFile(file: File) {
  isProcessing.value = true
  selectedFile.value = file
  importError.value = null
  importedConfig.value = null

  try {
    const result = await compositionStore.readConfigurationFile(file)
    if (result.ok) {
      importedConfig.value = result.value
    }
    else {
      importError.value = result.error
    }
  }
  finally {
    isProcessing.value = false
  }
}

async function applyImport() {
  if (!canApply.value || !importedConfig.value) {
    return
  }
  if (!await confirmLoss(t('zones.loss.importFile'))) {
    return
  }

  const result = await compositionStore.importConfiguration(importedConfig.value)

  if (!result.ok) {
    importError.value = result.error
    return
  }

  emit('imported', importedConfig.value)
  handleClose()
}

function handleClose() {
  clearFile()
  isDragging.value = false
  isProcessing.value = false

  emit('update:modelValue', false)
}

function clearFile() {
  selectedFile.value = null
  importError.value = null
  importedConfig.value = null
}
</script>

<template>
  <Modal
    :model-value="modelValue"
    :title="t('import.title')"
    max-width="2xl"
    @update:model-value="handleClose"
  >
    <div class="flex flex-col gap-4">
      <p class="text-sm text-base-content/70">
        {{ t('import.description') }}
      </p>

      <div
        v-if="!selectedFile"
        class="card card-dash rounded-field transition-colors"
        :class="{ 'bg-base-200': isDragging }"
        @drop.prevent="handleDrop"
        @dragover.prevent="handleDragOver"
        @dragleave="handleDragLeave"
      >
        <div class="card-body items-center gap-4 text-center">
          <div class="flex flex-row items-center justify-center gap-2">
            <i
              class="ri-file-upload-line text-3xl"
              aria-hidden="true"
            />
            <p class="text-lg font-medium">
              {{ t('import.dropHint') }}
            </p>
          </div>
          <p class="text-sm text-base-content/70">
            {{ t('import.or') }}
          </p>
          <label class="btn btn-wide focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary">
            <i
              class="ri-folder-3-line"
              aria-hidden="true"
            />
            {{ t('import.chooseFile') }}
            <input
              type="file"
              accept=".json"
              class="sr-only"
              @change="handleFileSelect"
            >
          </label>
        </div>
      </div>

      <Alert
        v-else-if="!isProcessing"
        type="info"
        icon="ri-file-3-line"
      >
        <div class="flex items-center gap-2">
          <span class="font-medium">{{ selectedFile.name }}</span>
          <span class="flex-1 text-sm tabular-nums text-base-content/70">
            ({{ formattedFileSize }} {{ t('import.kb') }})
          </span>
          <button
            type="button"
            class="btn btn-sm btn-ghost"
            @click="clearFile"
          >
            <i
              class="ri-close-line"
              aria-hidden="true"
            />
            {{ t('import.removeFile') }}
          </button>
        </div>
      </Alert>

      <div
        v-if="isProcessing"
        role="status"
        class="flex items-center justify-center py-8"
      >
        <div
          class="loading loading-spinner loading-lg text-primary"
          aria-hidden="true"
        />
        <span class="ml-4">{{ t('import.processing') }}</span>
      </div>

      <div
        v-if="(importError || importedConfig) && !isProcessing"
        class="flex flex-col gap-4"
      >
        <Alert
          v-if="!importError"
          type="success"
          icon="ri-check-line"
        >
          {{ t('import.valid') }}
        </Alert>

        <Alert
          v-if="importError"
          type="error"
        >
          <h3 class="font-semibold">
            {{ t('import.errorsTitle') }}
          </h3>
          <ul class="list-disc list-inside text-sm mt-1">
            <li
              v-for="(message, index) in errorMessages(importError)"
              :key="index"
            >
              {{ message }}
            </li>
          </ul>
        </Alert>

        <PanelSection
          v-if="importedConfig"
          :title="t('import.detailsTitle')"
        >
          <dl class="grid grid-cols-2 gap-2 text-sm">
            <template v-if="importedConfig.metadata.atlasName">
              <dt class="text-base-content/70">
                {{ t('import.atlas') }}
              </dt>
              <dd class="font-medium">
                {{ localize(importedConfig.metadata.atlasName) }}
              </dd>
            </template>
            <dt class="text-base-content/70">
              {{ t('import.territories') }}
            </dt>
            <dd class="font-medium tabular-nums">
              {{ importedConfig.territories.length }}
            </dd>
            <template v-if="importedConfig.metadata.exportDate">
              <dt class="text-base-content/70">
                {{ t('import.exportDate') }}
              </dt>
              <dd class="font-medium tabular-nums">
                {{ new Date(importedConfig.metadata.exportDate).toLocaleString(locale) }}
              </dd>
            </template>
          </dl>
        </PanelSection>
      </div>
    </div>

    <!-- Actions -->
    <template #actions>
      <button
        type="button"
        class="btn btn-ghost"
        @click="handleClose"
      >
        {{ t('common.cancel') }}
      </button>
      <button
        type="button"
        class="btn btn-primary"
        :disabled="!canApply"
        @click="applyImport"
      >
        <i
          class="ri-check-line"
          aria-hidden="true"
        />
        {{ t('import.apply') }}
      </button>
    </template>
  </Modal>
</template>
