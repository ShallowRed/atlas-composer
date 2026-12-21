<script setup lang="ts">
import type { ShallowRef } from 'vue'
import { formatDate, useEventListener } from '@vueuse/core'
import { computed, nextTick, shallowRef, useTemplateRef, watch, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import Modal from '@/components/ui/primitives/Modal.vue'
import { useCompositionLossGuard } from '@/composables/useCompositionLossGuard'
import { useCompositionStore } from '@/stores/composition'
import { useSavedCompositionStore } from '@/stores/saved-composition'
import { useUIStore } from '@/stores/ui'
import { downloadBlob } from '@/utils/download'
import { logger } from '@/utils/logger'

const debug = logger.vue.component

const { t, d } = useI18n()
const compositionStore = useCompositionStore()
const savedComposition = useSavedCompositionStore()
const uiStore = useUIStore()
const { pendingMessage } = useCompositionLossGuard()

const longDate = (date: number) => d(date, { dateStyle: 'long' })

// It leaves the place to the confirmation of a leave, and comes back when the person stays
const isUnreadableOpen = computed(() =>
  savedComposition.unreadable !== null && !compositionStore.isInitializing && pendingMessage.value === null)

// A closing under the confirmation of a leave is no answer: it would replace the unreadable text
function onUnreadableClosed() {
  if (isUnreadableOpen.value) {
    savedComposition.dismissUnreadable()
  }
}

const unreadableMessage = computed(() => {
  const date = savedComposition.unreadable?.date ?? null
  return date === null
    ? t('savedComposition.unreadable.messageWithoutDate')
    : t('savedComposition.unreadable.message', { date: longDate(date) })
})

const replacementMessage = computed(() => {
  const replacement = savedComposition.pendingReplacement
  return replacement
    ? t('savedComposition.replacement.message', { date: longDate(replacement.date) }, replacement.tracedZoneCount)
    : ''
})

// The buttons property tells a held pointer even when its release was lost, on a native menu for example
const isPointerHeld = shallowRef(false)
useEventListener(window, ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'], (event: PointerEvent) => {
  isPointerHeld.value = event.buttons > 0
}, { capture: true, passive: true })

// One window at a time: under another confirmation, the question goes without answer until the next change.
// The window waits for the end of a drag, which it would cut
const isReplacementOpen = shallowRef(false)
watchEffect(() => {
  if (pendingMessage.value !== null) {
    savedComposition.isReplacementAsked = false
  }
  if (!savedComposition.isReplacementAsked) {
    isReplacementOpen.value = false
  }
  else if (!isPointerHeld.value) {
    isReplacementOpen.value = true
  }
})

// Modal also emits when the dialog closes after an answer, or without one under the confirmation of a leave
function onReplacementClosed() {
  if (savedComposition.isReplacementAsked) {
    savedComposition.answerReplacement('keep')
  }
}

// Modal gives the focus to its box when it opens; Enter then downloads, which loses nothing
function focusOnOpening(button: Readonly<ShallowRef<HTMLButtonElement | null>>) {
  watch(button, async () => {
    await nextTick()
    button.value?.focus()
  }, { flush: 'post' })
}
focusOnOpening(useTemplateRef<HTMLButtonElement>('unreadableDownload'))
focusOnOpening(useTemplateRef<HTMLButtonElement>('replacementDownload'))

// The text as the browser storage holds it, byte for byte
function download({ text, atlasId, date }: { text: string, atlasId: string | null, date: number | null }): boolean {
  const name = ['saved-composition', atlasId ?? 'unknown', ...(date === null ? [] : [formatDate(new Date(date), 'YYYY-MM-DD')])].join('-')
  try {
    downloadBlob(new Blob([text], { type: 'application/json;charset=utf-8' }), `${name}.json`)
    uiStore.showToast(t('export.downloadSuccess'), 'success')
    return true
  }
  catch (error) {
    debug('Failed to download the saved composition: %o', error)
    uiStore.showToast(t('export.downloadError'), 'error')
    return false
  }
}

function downloadUnreadable() {
  if (savedComposition.unreadable && download(savedComposition.unreadable)) {
    savedComposition.dismissUnreadable()
  }
}

function downloadReplaced() {
  if (savedComposition.pendingReplacement) {
    download(savedComposition.pendingReplacement)
  }
}
</script>

<template>
  <Modal
    :model-value="isUnreadableOpen"
    :title="t('savedComposition.unreadable.title')"
    icon="ri-error-warning-line"
    max-width="md"
    @update:model-value="onUnreadableClosed"
  >
    <p>{{ unreadableMessage }}</p>
    <template #actions>
      <button
        type="button"
        class="btn btn-ghost"
        @click="savedComposition.dismissUnreadable()"
      >
        {{ t('actions.close') }}
      </button>
      <button
        ref="unreadableDownload"
        type="button"
        class="btn btn-primary"
        @click="downloadUnreadable"
      >
        {{ t('export.downloadFile') }}
      </button>
    </template>
  </Modal>
  <Modal
    :model-value="isReplacementOpen"
    :title="t('savedComposition.replacement.title')"
    icon="ri-error-warning-line"
    max-width="md"
    @update:model-value="onReplacementClosed"
  >
    <p>{{ replacementMessage }}</p>
    <template #actions>
      <button
        ref="replacementDownload"
        type="button"
        class="btn"
        @click="downloadReplaced"
      >
        {{ t('export.downloadFile') }}
      </button>
      <button
        type="button"
        class="btn btn-ghost"
        @click="savedComposition.answerReplacement('keep')"
      >
        {{ t('savedComposition.replacement.keep') }}
      </button>
      <button
        type="button"
        class="btn btn-primary"
        @click="savedComposition.answerReplacement('replace')"
      >
        {{ t('savedComposition.replacement.replace') }}
      </button>
    </template>
  </Modal>
</template>
