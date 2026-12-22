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
    <ol
      class="tabs tabs-lift tabs-md w-fit max-w-full flex-nowrap sm:tabs-lg"
    >
      <li
        v-for="id in EDITOR_STEPS"
        :key="id"
        class="tab h-auto min-w-0 p-0 max-md:[--tab-p:--spacing(2)] max-sm:[--tab-p:--spacing(1.5)]"
        :class="id === step ? 'tab-active' : 'text-base-content/70 hover:text-base-content'"
      >
        <button
          type="button"
          class="flex min-h-(--tab-height) w-full min-w-0 flex-col items-start justify-center rounded-field px-(--tab-p) py-1.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
          :aria-current="id === step ? 'step' : undefined"
          @click="emit('select', id)"
        >
          <span class="max-w-full truncate font-semibold leading-tight"><span
            v-if="number(id) > 0"
            class="max-sm:hidden"
          >{{ number(id) }} · </span>{{ t(`steps.${id}.title`) }}</span>
          <span
            class="max-w-full truncate text-xs leading-tight max-sm:hidden"
            :class="{ 'opacity-70': id === step }"
          >{{ hint(id) }}</span>
        </button>
      </li>
    </ol>
  </nav>
</template>
