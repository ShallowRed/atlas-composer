<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useCompositionStore } from '@/stores/composition'

const { t } = useI18n()
const compositionStore = useCompositionStore()

const isApple = /Mac|iPhone|iPad/.test(navigator.userAgent)

const actions = computed(() => [
  { id: 'undo', label: t('history.undo'), icon: 'ri-arrow-go-back-line', keys: isApple ? '⌘Z' : 'Ctrl+Z', disabled: !compositionStore.canUndo, run: compositionStore.undo },
  { id: 'redo', label: t('history.redo'), icon: 'ri-arrow-go-forward-line', keys: isApple ? '⇧⌘Z' : 'Ctrl+Y', disabled: !compositionStore.canRedo, run: compositionStore.redo },
])
</script>

<template>
  <div
    class="flex"
    role="group"
    :aria-label="t('history.label')"
  >
    <button
      v-for="{ id, label, icon, keys, disabled, run } in actions"
      :key="id"
      type="button"
      class="btn btn-ghost btn-square btn-xs sm:btn-sm"
      :aria-label="label"
      :title="`${label} (${keys})`"
      :disabled="disabled"
      @click="run"
    >
      <i
        class="text-base"
        :class="icon"
        aria-hidden="true"
      />
    </button>
  </div>
</template>
