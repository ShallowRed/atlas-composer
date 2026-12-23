<script setup lang="ts">
import type { ProjectionCategoryType, ProjectionDefinition, ProjectionRecommendation } from '@/core/projections/types'
import type { ProjectionId } from '@/types/branded'

import { computed, ref, toRef } from 'vue'
import { useI18n } from 'vue-i18n'

import DropdownControl from '@/components/ui/forms/DropdownControl.vue'
import Modal from '@/components/ui/primitives/Modal.vue'
import ProjectionInfo from '@/components/ui/projections/ProjectionInfo.vue'
import { useProjectionRecommendations } from '@/composables/useProjectionRecommendations'
import { projectionRegistry } from '@/core/projections/registry'
import { getCategoryIcon } from '@/utils/projection-icons'

interface ProjectionOption {
  value: string
  label: string
  category?: string
}

interface ProjectionGroup {
  category: string
  options?: ProjectionOption[]
}

interface Props {
  label: string
  modelValue?: ProjectionId | null
  projectionGroups: ProjectionGroup[]
  recommendations?: ProjectionRecommendation[]
  showRecommendations?: boolean
  disabled?: boolean
  loading?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  modelValue: undefined,
  recommendations: undefined,
  showRecommendations: true,
  disabled: false,
  loading: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: ProjectionId]
  'change': [value: ProjectionId]
}>()

const { t } = useI18n()

const { getBadge, getCssClass, getLevel } = useProjectionRecommendations(
  toRef(props, 'recommendations'),
)

const showInfoModal = ref(false)
const infoProjection = ref<ProjectionDefinition | null>(null)

const projectionGroupsWithBadges = computed(() => {
  return props.projectionGroups.map(group => ({
    key: group.category,
    label: t(`projections.categories.${group.category}`),
    icon: getCategoryIcon(group.category as ProjectionCategoryType),
    options: group.options?.map((option) => {
      const projectionId = option.value as ProjectionId
      const badge = props.showRecommendations ? getBadge(projectionId) : undefined
      const cssClass = badge ? getCssClass(projectionId) : undefined
      const level = props.showRecommendations ? getLevel(projectionId) : undefined

      const badgeWithClass = badge && cssClass ? `${badge} ${cssClass}` : badge

      return {
        ...option,
        label: t(option.label),
        badge: badgeWithClass,
        badgeLabel: level ? t(`projections.recommendation.${level}`) : undefined,
      }
    }),
  }))
})

function showProjectionInfo() {
  if (props.modelValue) {
    const projection = projectionRegistry.get(props.modelValue)
    if (projection) {
      infoProjection.value = projection
      showInfoModal.value = true
    }
  }
}

function closeInfoModal() {
  showInfoModal.value = false
}

function handleUpdate(value: string) {
  emit('update:modelValue', value as ProjectionId)
  emit('change', value as ProjectionId)
}
</script>

<template>
  <div>
    <!-- Loading skeleton -->
    <div
      v-if="loading"
      class="skeleton h-12 w-full"
    />

    <!-- Dropdown -->
    <DropdownControl
      v-else
      :model-value="modelValue as string"
      :label="label"
      icon="ri-global-line"
      :disabled="disabled"
      :option-groups="projectionGroupsWithBadges"
      @update:model-value="handleUpdate"
    >
      <template #label-action>
        <button
          type="button"
          class="btn btn-ghost btn-xs btn-circle shrink-0"
          :title="t('common.showProjectionInformation')"
          :aria-label="t('common.showProjectionInformation')"
          :disabled="!modelValue"
          @click="showProjectionInfo"
        >
          <i
            class="text-base ri-information-line"
            aria-hidden="true"
          />
        </button>
      </template>
    </DropdownControl>

    <!-- Projection info modal -->
    <Modal
      v-model="showInfoModal"
      icon="ri-information-line"
      :title="t('common.projectionInformation')"
      max-width="2xl"
    >
      <ProjectionInfo
        v-if="infoProjection"
        :projection="infoProjection"
        :show-metadata="true"
      />

      <template #actions>
        <button
          type="button"
          class="btn btn-ghost"
          @click="closeInfoModal"
        >
          {{ t('common.close') }}
        </button>
      </template>
    </Modal>
  </div>
</template>
