<script setup lang="ts">
import type { AtlasId } from '@/types/branded'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import Modal from '@/components/ui/primitives/Modal.vue'
import { useAtlasList } from '@/composables/useAtlasList'
import { useViewState } from '@/composables/useViewState'
import { useAtlasStore } from '@/stores/atlas'

// The window goes to the body: the attributes of the parent, such as its width, go to the button
defineOptions({ inheritAttrs: false })

defineProps<{
  // The free world opens the window from the starting point, without the button of the atlas
  showTrigger: boolean
}>()

const emit = defineEmits<{
  choose: [atlasId: AtlasId]
}>()

const open = defineModel<boolean>('open', { default: false })

const { t } = useI18n()
const { atlasList } = useAtlasList()
const { isFreeWorldMode } = useViewState()
const atlasStore = useAtlasStore()

const current = computed(() => atlasList.value.flatMap(group => group.options).find(atlas => atlas.value === atlasStore.selectedAtlasId))

// The open atlas, chosen again outside the free world, changes nothing
function choose(atlasId: AtlasId) {
  open.value = false
  if (atlasId !== atlasStore.selectedAtlasId || isFreeWorldMode.value) {
    emit('choose', atlasId)
  }
}
</script>

<template>
  <button
    v-if="showTrigger"
    v-bind="$attrs"
    type="button"
    class="btn btn-outline border-base-300 min-w-0 justify-start font-normal"
    :aria-label="`${t('start.pickAtlas')} (${current?.label ?? ''})`"
    @click="open = true"
  >
    <span aria-hidden="true">{{ current?.icon }}</span>
    <span class="truncate">{{ current?.label }}</span>
    <i
      class="ri-arrow-right-s-line ml-auto opacity-60"
      aria-hidden="true"
    />
  </button>

  <Modal
    v-model="open"
    :title="t('start.pickAtlas')"
    icon="ri-book-open-line"
    max-width="4xl"
  >
    <div class="flex flex-col gap-5">
      <section
        v-for="group in atlasList"
        :key="group.id"
      >
        <h3 class="mb-2 text-sm font-medium text-base-content/70">
          {{ group.label }}
        </h3>
        <ul class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          <li
            v-for="atlas in group.options"
            :key="atlas.value"
          >
            <button
              type="button"
              class="flex w-full items-center gap-3 rounded-box border p-3 text-left transition-colors hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              :class="atlas.value === atlasStore.selectedAtlasId && !isFreeWorldMode ? 'border-base-content bg-base-200' : 'border-base-300'"
              :aria-current="atlas.value === atlasStore.selectedAtlasId && !isFreeWorldMode ? 'true' : undefined"
              @click="choose(atlas.value)"
            >
              <span
                class="text-2xl leading-none"
                aria-hidden="true"
              >{{ atlas.icon }}</span>
              <span class="flex min-w-0 flex-col">
                <span class="truncate font-medium">{{ atlas.label }}</span>
                <span class="flex gap-1 text-xs text-base-content/60">
                  <i
                    v-for="view in atlas.views"
                    :key="view.mode"
                    :class="view.icon"
                    :title="view.label"
                    aria-hidden="true"
                  />
                  <span class="sr-only">{{ atlas.views.map(view => view.label).join(', ') }}</span>
                </span>
              </span>
            </button>
          </li>
        </ul>
      </section>
      <RouterLink
        :to="{ path: '/atlas', query: { atlas: atlasStore.selectedAtlasId } }"
        class="link self-start text-sm"
      >
        {{ t('start.gallery') }}
      </RouterLink>
    </div>
  </Modal>
</template>
