<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

export type AlertType = 'info' | 'success' | 'warning' | 'error'

interface Props {
  type?: AlertType
  soft?: boolean
  icon?: string
  size?: 'xs' | 'sm' | 'md'
  dismissible?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  type: 'info',
  soft: true,
  icon: undefined,
  size: undefined,
  dismissible: false,
})

const emit = defineEmits<{
  dismiss: []
}>()

const { t } = useI18n()

// Written in full, since Tailwind generates only the classes it finds in the code
const typeClasses = { info: 'alert-info', success: 'alert-success', warning: 'alert-warning', error: 'alert-error' }
const iconColors = { info: 'text-info', success: 'text-success', warning: 'text-warning', error: 'text-error' }
const textSizes = { xs: 'text-xs', sm: 'text-sm', md: 'text-base' }

const defaultIcons = {
  info: 'ri-information-line',
  success: 'ri-checkbox-circle-line',
  warning: 'ri-alert-line',
  error: 'ri-error-warning-line',
}

const displayIcon = computed(() => props.icon || defaultIcons[props.type])
const role = computed(() => props.type === 'error' || props.type === 'warning' ? 'alert' : 'status')
</script>

<template>
  <div
    :role="role"
    class="alert items-start"
    :class="[
      { 'alert-soft text-base-content': soft },
      typeClasses[type],
      size ? textSizes[size] : '',
    ]"
  >
    <i
      v-if="displayIcon"
      :class="[displayIcon, { [iconColors[type]]: soft }]"
      aria-hidden="true"
    />
    <div class="flex-1">
      <slot />
    </div>
    <button
      v-if="dismissible"
      type="button"
      class="btn btn-sm btn-ghost btn-square -my-1.5"
      :aria-label="t('actions.close')"
      @click="emit('dismiss')"
    >
      <i
        class="ri-close-line"
        aria-hidden="true"
      />
    </button>
  </div>
</template>
