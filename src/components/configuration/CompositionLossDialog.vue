<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Modal from '@/components/ui/primitives/Modal.vue'
import { useCompositionLossGuard } from '@/composables/useCompositionLossGuard'

const { t } = useI18n()
const { pendingAction, answer } = useCompositionLossGuard()

const open = computed({
  get: () => pendingAction.value !== null,
  set: (value) => {
    if (!value) {
      answer(false)
    }
  },
})
</script>

<template>
  <Modal
    v-model="open"
    :title="t('zones.loss.title')"
    icon="ri-error-warning-line"
    max-width="md"
  >
    <p>{{ t('zones.loss.message', { action: pendingAction }) }}</p>
    <template #actions>
      <button
        type="button"
        class="btn btn-ghost"
        @click="answer(false)"
      >
        {{ t('zones.loss.cancel') }}
      </button>
      <button
        type="button"
        class="btn btn-primary"
        @click="answer(true)"
      >
        {{ t('zones.loss.confirm') }}
      </button>
    </template>
  </Modal>
</template>
