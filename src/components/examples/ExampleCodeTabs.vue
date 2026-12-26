<script setup lang="ts">
import type { CodeTab } from '@/components/examples/CodeTabs.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import CodeTabs from '@/components/examples/CodeTabs.vue'
import { SNIPPETS } from '@/core/examples'

const TAB_ORDER = ['d3', 'plot', 'proj', 'cli'] as const

const { t } = useI18n()

const tabs = computed<CodeTab[]>(() => TAB_ORDER.map(id => ({
  id,
  label: t(`examples.code.tabs.${id}`),
  code: SNIPPETS[id],
})))
</script>

<template>
  <CodeTabs
    :tabs="tabs"
    :tablist-label="t('examples.code.tablistLabel')"
  />
</template>
