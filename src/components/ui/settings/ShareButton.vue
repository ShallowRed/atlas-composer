<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useClipboardCopy } from '@/composables/useClipboardCopy'
import { useUrlState } from '@/composables/useUrlState'
import { useCompositionEntriesStore } from '@/stores/composition-entries'

const { t } = useI18n()
const { copyShareableUrl } = useUrlState()
const entriesStore = useCompositionEntriesStore()
const hasZones = computed(() => entriesStore.tracedZoneCodes.length > 0)

const { state, copy } = useClipboardCopy()
const copied = computed(() => state.value === 'copied')
const error = computed(() => state.value === 'error')

const label = computed(() => t(copied.value ? (hasZones.value ? 'share.copiedWithoutZones' : 'share.copied') : error.value ? 'share.error' : 'share.button'))
const statusAnnouncement = computed(() => (copied.value || error.value) ? label.value : '')

function handleCopy() {
  void copy(copyShareableUrl)
}
</script>

<template>
  <div class="inline-flex">
    <button
      type="button"
      class="btn btn-sm gap-2"
      :class="{
        'btn-success': copied,
        'btn-error': error,
      }"
      :title="hasZones ? t('share.withoutZones') : undefined"
      @click="handleCopy"
    >
      <i
        v-if="!copied && !error"
        class="ri-share-line"
        aria-hidden="true"
      />
      <i
        v-else-if="copied"
        class="ri-check-line"
        aria-hidden="true"
      />
      <i
        v-else
        class="ri-error-warning-line"
        aria-hidden="true"
      />
      <span>{{ label }}</span>
    </button>
    <span
      class="sr-only"
      role="status"
      aria-live="polite"
    >{{ statusAnnouncement }}</span>
  </div>
</template>
