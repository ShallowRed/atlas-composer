<script setup lang="ts">
import type { ParameterIssue } from '@/core/types/errors'

import { useI18n } from 'vue-i18n'
import Alert from '@/components/ui/primitives/Alert.vue'
import { useErrorMessage } from '@/composables/useErrorMessage'

defineProps<{
  issues: ParameterIssue[]
}>()

const { t } = useI18n()
const { parameterIssueMessage } = useErrorMessage()
</script>

<template>
  <div class="parameter-validation-feedback">
    <Alert
      type="error"
    >
      <p class="font-semibold">
        {{ t('validation.errors.title') }}
      </p>
      <ul class="list-disc list-inside mt-1">
        <li
          v-for="issue in issues"
          :key="`${issue.code}-${issue.parameter}`"
          class="text-sm"
        >
          {{ parameterIssueMessage(issue) }}
        </li>
      </ul>
    </Alert>
  </div>
</template>
