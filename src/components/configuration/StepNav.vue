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
    <ol class="flex w-fit max-w-full gap-1">
      <li
        v-for="id in EDITOR_STEPS"
        :key="id"
        class="min-w-0 flex-auto"
      >
        <button
          type="button"
          class="flex h-full w-full flex-col items-start rounded-field px-3 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary lg:px-4"
          :class="id === step ? 'bg-base-100 shadow-sm' : 'text-base-content/70 hover:text-base-content'"
          :aria-current="id === step ? 'step' : undefined"
          @click="emit('select', id)"
        >
          <span class="max-w-full truncate text-sm font-semibold"><span
            v-if="number(id) > 0"
            class="max-sm:hidden"
          >{{ number(id) }} · </span>{{ t(`steps.${id}.title`) }}</span>
          <span
            class="max-w-full truncate text-xs max-sm:hidden"
            :class="{ 'opacity-70': id === step }"
          >{{ hint(id) }}</span>
        </button>
      </li>
    </ol>
  </nav>
</template>
