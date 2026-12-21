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

function handleCopy() {
  void copy(copyShareableUrl)
}
</script>

<template>
  <button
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
    />
    <i
      v-else-if="copied"
      class="ri-check-line"
    />
    <i
      v-else
      class="ri-error-warning-line"
    />
    <span>{{ label }}</span>
  </button>
</template>
