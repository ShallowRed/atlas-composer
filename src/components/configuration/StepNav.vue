<script setup lang="ts">
import type { EditorStep } from '@/composables/useEditorStep'
import { useI18n } from 'vue-i18n'
import { EDITOR_STEPS } from '@/composables/useEditorStep'

defineProps<{ step: EditorStep }>()

const emit = defineEmits<{
  select: [step: EditorStep]
}>()

const { t } = useI18n()

const NUMBERED_STEPS: readonly EditorStep[] = ['zones', 'composition']

function label(id: EditorStep): string {
  const number = NUMBERED_STEPS.indexOf(id) + 1
  return number > 0 ? `${number} · ${t(`steps.${id}.title`)}` : t(`steps.${id}.title`)
}
</script>

<template>
  <nav :aria-label="t('steps.label')">
    <ol class="flex overflow-hidden rounded-box border border-base-300 bg-base-100">
      <li
        v-for="id in EDITOR_STEPS"
        :key="id"
        class="min-w-0 flex-auto border-l border-base-300 first:border-l-0 sm:flex-1"
      >
        <button
          type="button"
          class="flex h-full w-full flex-col items-start px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary lg:px-5"
          :class="id === step ? 'bg-neutral text-neutral-content' : 'hover:bg-base-200'"
          :aria-current="id === step ? 'step' : undefined"
          @click="emit('select', id)"
        >
          <span class="max-w-full truncate text-sm font-semibold lg:text-base">{{ label(id) }}</span>
          <span class="max-w-full truncate text-xs opacity-70 max-sm:hidden">{{ t(`steps.${id}.hint`) }}</span>
        </button>
      </li>
    </ol>
  </nav>
</template>
