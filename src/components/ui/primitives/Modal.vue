<script setup lang="ts">
import { onBeforeUnmount, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useOpenDialogs } from '@/composables/useOpenDialogs'

interface Props {
  modelValue: boolean
  icon?: string
  title?: string
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '4xl'
  showCloseButton?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  icon: undefined,
  title: undefined,
  maxWidth: '2xl',
  showCloseButton: true,
})

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()

const { t } = useI18n()
const { addDialog, removeDialog } = useOpenDialogs()

// Written out, so that Tailwind generates each class
const MAX_WIDTH_CLASSES: Record<NonNullable<Props['maxWidth']>, string> = {
  'sm': 'lg:max-w-sm',
  'md': 'lg:max-w-md',
  'lg': 'lg:max-w-lg',
  'xl': 'lg:max-w-xl',
  '2xl': 'lg:max-w-2xl',
  '4xl': 'lg:max-w-4xl',
}

const titleId = useId()
const dialogRef = ref<HTMLDialogElement | null>(null)
const modalBoxRef = ref<HTMLElement | null>(null)

function close() {
  emit('update:modelValue', false)
}

// The close event of a dialog closed by Escape; the one of a dialog already removed from the page comes too late
function handleClose(event: Event) {
  if (event.target === dialogRef.value) {
    close()
  }
}

// showModal keeps the focus inside the window
watch(dialogRef, (dialog) => {
  if (dialog) {
    dialog.showModal()
    addDialog(dialog)
    modalBoxRef.value?.focus()
  }
}, { immediate: true, flush: 'post' })

// Closed before its removal from the page, the dialog gives the focus back to the element that had it
function closeDialog() {
  if (dialogRef.value) {
    removeDialog(dialogRef.value)
    dialogRef.value.close()
  }
}
watch(() => props.modelValue, (isOpen) => {
  if (!isOpen) {
    closeDialog()
  }
})
onBeforeUnmount(closeDialog)
</script>

<template>
  <Teleport to="body">
    <dialog
      v-if="modelValue"
      ref="dialogRef"
      class="modal modal-open modal-bottom lg:modal-middle"
      :aria-labelledby="titleId"
      @click.self="close"
      @close="handleClose"
    >
      <div
        ref="modalBoxRef"
        class="modal-box max-h-60vh"
        :class="MAX_WIDTH_CLASSES[maxWidth]"
        tabindex="-1"
      >
        <!-- Header -->
        <div class="mb-4 flex items-center justify-between">
          <h3
            :id="titleId"
            class="text-lg font-bold"
          >
            <slot name="title">
              <i
                v-if="icon"
                class="mr-1"
                :class="icon"
              />
              {{ title }}
            </slot>
          </h3>
          <button
            v-if="showCloseButton"
            class="btn btn-circle btn-ghost btn-sm"
            :aria-label="t('actions.close')"
            @click="close"
          >
            <i class="ri-close-line" />
          </button>
        </div>

        <!-- Content -->
        <slot />

        <!-- Actions, kept in view at the bottom of a window whose content scrolls -->
        <div
          v-if="$slots.actions"
          class="modal-action flex-wrap sticky -bottom-6 -mx-6 -mb-6 bg-base-100 px-6 pb-6 pt-3"
        >
          <slot name="actions" />
        </div>
      </div>
    </dialog>
  </Teleport>
</template>
