<script setup lang="ts">
import type { Toast } from '@/components/ui/export/ToastNotification.vue'
import { useTitle } from '@vueuse/core'
import { computed, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterView, useRoute } from 'vue-router'
import ToastNotification from '@/components/ui/export/ToastNotification.vue'
import AppFooter from '@/components/ui/layout/AppFooter.vue'
import AppHeader from '@/components/ui/layout/AppHeader.vue'
import { useErrorMessage } from '@/composables/useErrorMessage'
import { useLocalizedName } from '@/composables/useLocalizedName'
import { useUrlState } from '@/composables/useUrlState'
import { useCompositionStore } from '@/stores/composition'
import { useGeoDataStore } from '@/stores/geoData'
import { useUIStore } from '@/stores/ui'

const route = useRoute()
const compositionStore = useCompositionStore()
const geoDataStore = useGeoDataStore()
const uiStore = useUIStore()
const { errorMessage } = useErrorMessage()
const { t } = useI18n()
const { localize } = useLocalizedName()
const { openFromAddress } = useUrlState()

useTitle(computed(() => {
  const { title, titleKey } = route.meta
  const pageName = title ? localize(title) : titleKey && t(titleKey)
  return pageName ? `${pageName} - ${t('app.title')}` : t('app.title')
}))

const fillsViewport = computed(() => route.meta.fillViewport === true)

const GEO_DATA_TOAST_ID = 'geo-data-error'

// Another page of the site opens the editor again on the return to it
const canRetryOpening = computed(() => compositionStore.hasOpeningFailed && route.name === 'map')

const toasts = computed<Toast[]>(() => [
  ...(geoDataStore.error
    ? [{
        id: GEO_DATA_TOAST_ID,
        message: errorMessage(geoDataStore.error),
        type: 'error' as const,
        action: canRetryOpening.value ? t('actions.retry') : undefined,
      }]
    : []),
  ...uiStore.toasts.map(toast => ({
    id: toast.id,
    type: toast.type,
    message: 'error' in toast ? errorMessage(toast.error) : toast.message,
  })),
])

const main = useTemplateRef<HTMLElement>('main')

// The message leaves with its button, which had the focus: the page takes it
function retryOpening() {
  main.value?.focus({ preventScroll: true })
  void openFromAddress()
}

function closeToast(id: string) {
  if (id === GEO_DATA_TOAST_ID) {
    geoDataStore.clearError()
  }
  else {
    uiStore.dismissToast(id)
  }
}
</script>

<template>
  <div
    class="body__inner flex min-h-dvh flex-col bg-base-200"
    :class="{ 'app-shell': fillsViewport, '[--page-width:var(--container-7xl)]': route.meta.isWide }"
  >
    <!-- The fragment of the address can hold the composition of a link: the focus moves without changing it -->
    <a
      href="#main-content"
      class="btn btn-primary btn-sm sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50"
      @click.prevent="main?.focus()"
    >
      {{ t('nav.skipToContent') }}
    </a>
    <AppHeader />
    <main
      id="main-content"
      ref="main"
      tabindex="-1"
      class="outline-none"
      :class="{ 'page-column': !fillsViewport }"
    >
      <RouterView class="flex-1" />
    </main>
    <AppFooter v-if="!fillsViewport" />

    <ToastNotification
      :toasts="toasts"
      @close="closeToast"
      @action="retryOpening"
    />
  </div>
</template>

<style scoped>
@reference "./styles.css";
.body__inner main {
  @apply flex flex-1 flex-col py-8 sm:py-10;
}

.body__inner.app-shell {
  @apply lg:h-dvh lg:flex lg:flex-col lg:overflow-hidden;
}

.body__inner.app-shell main {
  @apply min-h-0 max-w-none px-2 pt-6 pb-2 sm:px-4 sm:pt-8 sm:pb-4 lg:flex-1;
}
</style>
