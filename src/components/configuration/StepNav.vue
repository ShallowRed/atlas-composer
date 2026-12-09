<script setup lang="ts">
import type { EditorStep } from '@/composables/useEditorStep'
import { useI18n } from 'vue-i18n'
import { useCurrentAtlas } from '@/composables/useCurrentAtlas'
import { EDITOR_STEPS } from '@/composables/useEditorStep'
import { useViewState } from '@/composables/useViewState'

defineProps<{ step: EditorStep }>()

const emit = defineEmits<{
  select: [step: EditorStep]
}>()

const { t } = useI18n()
const { currentAtlasName } = useCurrentAtlas()
const { isFreeWorldMode } = useViewState()

const NUMBERED_STEPS: readonly EditorStep[] = ['zones', 'composition']

function number(id: EditorStep): number {
  return NUMBERED_STEPS.indexOf(id) + 1
}

function hint(id: EditorStep): string {
  if (id !== 'atlas') {
    return t(`steps.${id}.hint`)
  }
  return isFreeWorldMode.value ? t('start.world') : currentAtlasName.value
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
          <span class="max-w-full truncate text-sm font-semibold lg:text-base"><span
            v-if="number(id) > 0"
            class="max-sm:hidden"
          >{{ number(id) }} · </span>{{ t(`steps.${id}.title`) }}</span>
          <span class="max-w-full truncate text-xs opacity-70 max-sm:hidden">{{ hint(id) }}</span>
        </button>
      </li>
    </ol>
  </nav>
</template>
