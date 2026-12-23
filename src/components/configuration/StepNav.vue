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
      class="tabs tabs-lift w-fit max-w-full flex-nowrap [--step-px:--spacing(3)] [--step-py:--spacing(2)] sm:max-md:[--step-px:--spacing(2)] md:[--step-px:--spacing(4)] md:[--step-py:--spacing(2.5)]"
    >
      <li
        v-for="id in EDITOR_STEPS"
        :key="id"
        class="tab h-auto min-w-0 p-0"
        :class="id === step ? 'tab-active text-base-content' : 'text-base-content/75 hover:text-base-content'"
      >
        <button
          type="button"
          class="group flex min-h-9 w-full min-w-0 flex-col items-start justify-center gap-0.5 rounded-field text-left text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
          :class="id === step
            ? 'px-[calc(var(--step-px)-var(--border))] pt-(--step-py) pb-[calc(var(--step-py)+var(--border))]'
            : 'px-(--step-px) pt-[calc(var(--step-py)+var(--border))] pb-(--step-py)'"
          :aria-current="id === step ? 'step' : undefined"
          @click="emit('select', id)"
        >
          <span
            class="max-w-full truncate font-semibold leading-snug"
            :class="id === step ? 'text-base-content' : 'text-base-content/75 group-hover:text-base-content'"
          >{{ t(`steps.${id}.title`) }}</span>
          <span
            class="max-w-full truncate text-xs leading-snug max-sm:hidden"
            :class="id === step ? 'text-base-content/65' : 'text-base-content/60 group-hover:text-base-content/70'"
          >{{ hint(id) }}</span>
        </button>
      </li>
    </ol>
  </nav>
</template>
