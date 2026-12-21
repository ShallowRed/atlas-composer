<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useClipboardCopy } from '@/composables/useClipboardCopy'
import { useTabList } from '@/composables/useTabList'

export interface CodeTab {
  id: string
  label: string
  code: string
}

const props = defineProps<{
  tabs: readonly CodeTab[]
  tablistLabel: string
}>()

const { t } = useI18n()
const activeId = ref(props.tabs[0]?.id ?? '')

watch(() => props.tabs, (nextTabs) => {
  if (!nextTabs.some(tab => tab.id === activeId.value)) {
    activeId.value = nextTabs[0]?.id ?? ''
  }
})

const tabIds = computed(() => props.tabs.map(tab => tab.id))
const activeCode = computed(() => props.tabs.find(tab => tab.id === activeId.value)?.code ?? '')

const { state: copyState, copy, reset } = useClipboardCopy()

watch(activeCode, () => {
  reset()
})

function selectTab(id: string) {
  activeId.value = id
  reset()
}

const { tabId, panelId, onTabKeydown } = useTabList(
  useTemplateRef<HTMLButtonElement[]>('tabButtons'),
  tabIds,
  activeId,
  selectTab,
)

function copyCode() {
  if (activeCode.value) {
    void copy(activeCode.value)
  }
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div
        role="tablist"
        :aria-label="tablistLabel"
        class="tabs tabs-box tabs-sm flex-wrap"
      >
        <button
          v-for="tab in tabs"
          :id="tabId(tab.id)"
          ref="tabButtons"
          :key="tab.id"
          type="button"
          role="tab"
          class="tab whitespace-nowrap"
          :aria-selected="activeId === tab.id"
          :aria-controls="panelId(tab.id)"
          :tabindex="activeId === tab.id ? 0 : -1"
          @click="selectTab(tab.id)"
          @keydown="onTabKeydown"
        >
          {{ tab.label }}
        </button>
      </div>

      <button
        type="button"
        class="btn btn-sm gap-1.5"
        :class="{
          'btn-success': copyState === 'copied',
          'btn-error': copyState === 'error',
        }"
        @click="copyCode"
      >
        <i
          :class="copyState === 'copied' ? 'ri-check-line' : copyState === 'error' ? 'ri-error-warning-line' : 'ri-file-copy-line'"
          aria-hidden="true"
        />
        <span>{{ copyState === 'copied' ? t('examples.code.copied') : copyState === 'error' ? t('examples.code.copyError') : t('examples.code.copy') }}</span>
      </button>
    </div>

    <div
      :id="panelId(activeId)"
      role="tabpanel"
      :aria-labelledby="tabId(activeId)"
    >
      <pre class="overflow-x-auto rounded-box bg-base-200 p-4 text-xs leading-relaxed sm:text-sm"><code>{{ activeCode }}</code></pre>
    </div>
  </div>
</template>
