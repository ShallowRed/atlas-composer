<script setup lang="ts">
import type { AtlasViewId, Placement } from '@/core/atlas-views'
import type { PresetPreviewSource } from '@/stores/examples'
import { useElementSize } from '@vueuse/core'
import { computed, shallowRef, toRef, useId, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Alert from '@/components/ui/primitives/Alert.vue'
import { useAtlasViews } from '@/composables/useAtlasViews'
import { useErrorMessage } from '@/composables/useErrorMessage'
import { usePlacementTransition } from '@/composables/usePlacementTransition'
import { ATLAS_VIEWS, isNarrow, nearestTarget, placeCard, placeRect, unionOf } from '@/core/atlas-views'

const props = defineProps<{
  source: PresetPreviewSource
  label: string
  nameOf: (code: string) => string
}>()

const { t } = useI18n()
const { errorMessage } = useErrorMessage()

const stageElement = useTemplateRef<HTMLElement>('stageElement')
const { width, height } = useElementSize(stageElement)
// Before its first layout, and in a test, the stage has no size
const stage = computed(() => ({ width: width.value || 960, height: height.value || 600 }))

const { frames, territories, placements, targets, map, land, showsWays, factsOf, summaryOf, worldError, loadWorld } = useAtlasViews(toRef(props, 'source'), stage, props.nameOf)

const view = shallowRef<AtlasViewId>('map')
const { moment, isMoving, leave } = usePlacementTransition(view, frames, placements)
const viewName = useId()
const chosenView = computed({
  get: () => view.value,
  set(next) {
    leave()
    view.value = next
    if (next === 'place') {
      void loadWorld()
    }
  },
})

const viewTargets = computed(() => targets[view.value].value)

// A pointer shows the facts of a territory as it passes, and a click keeps them until the next one
const pointedCode = shallowRef<string>()
const keptCode = shallowRef<string>()
const selected = computed(() => territories.value.get(keptCode.value ?? pointedCode.value ?? ''))
const facts = computed(() => selected.value ? factsOf(selected.value) : [])
watch(territories, () => pointedCode.value = undefined)

const transformOf = ({ scale, x, y }: Placement) => `translate(${x} ${y}) scale(${scale})`
const frameRects = computed(() => frames.value.map(frame => ({ frame, rect: placeRect(frame.rect, placements.value.map.get(frame.key)!) })))
const marks = computed(() => targets.place.value.map(({ code, rect }) => {
  const drawn = map.value.territories.find(territory => territory.code === code)?.rect
  return {
    code,
    x: (rect.left + rect.right) / 2,
    y: (rect.top + rect.bottom) / 2,
    isDrawn: territories.value.get(code)!.frames.length > 0,
    isSmall: !drawn || Math.max(drawn.right - drawn.left, drawn.bottom - drawn.top) <= 26,
  }
}))

function toggle(code: string | undefined) {
  keptCode.value = code === keptCode.value ? undefined : code
  pointedCode.value = undefined
}

function codeAt(event: MouseEvent): string | undefined {
  const { left, top } = stageElement.value!.getBoundingClientRect()
  const [x, y] = [event.clientX - left, event.clientY - top]
  const drawnCode = (event.target as Element).closest('[data-code]')?.getAttribute('data-code') ?? undefined
  if (view.value === 'map') {
    const frame = [...frameRects.value].reverse().find(({ rect }) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom)?.frame
    if (frame && !frame.isCrowded) {
      return frame.territories.length > 1 && drawnCode ? drawnCode : frame.leadCode
    }
  }
  return drawnCode ?? nearestTarget(viewTargets.value, [x, y])?.code
}

function point(event: PointerEvent) {
  if (event.pointerType === 'mouse' && !isMoving.value) {
    pointedCode.value = codeAt(event)
  }
}

function leaveStage() {
  pointedCode.value = undefined
}

function focusTarget(event: FocusEvent, code: string) {
  if ((event.currentTarget as Element).matches(':focus-visible')) {
    keptCode.value = code
  }
}

// The box of the chosen territory in the view, with its label
const selectedRect = computed(() => {
  const code = selected.value?.code
  if (!code) {
    return null
  }
  const target = viewTargets.value.find(item => item.code === code)
  if (target) {
    return target.label ? unionOf([target.rect, target.label.rect]) : target.rect
  }
  if (view.value === 'place') {
    return map.value.territories.find(territory => territory.code === code)?.rect ?? null
  }
  const rects = frames.value.flatMap(({ key, territories: drawn }) => drawn
    .filter(territory => territory.code === code)
    .map(({ rect }) => placeRect(rect, placements.value[view.value].get(key)!)))
  return rects.length > 0 ? unionOf(rects.slice(0, 1)) : null
})

const card = useTemplateRef<HTMLElement>('card')
const { width: cardWidth, height: cardHeight } = useElementSize(card, undefined, { box: 'border-box' })
const cardPosition = computed(() => {
  if (!selectedRect.value) {
    return undefined
  }
  const { left, top } = placeCard(selectedRect.value, { width: cardWidth.value || 256, height: cardHeight.value || 112 }, stage.value)
  return { left: `${left}px`, top: `${top}px` }
})
// A narrow stage has no room beside the territory: its facts take the place of the sentence above the map
const showsCard = computed(() => !isNarrow(stage.value) && !isMoving.value && selected.value && cardPosition.value)
</script>

<template>
  <div class="card card-border overflow-clip bg-base-100">
    <fieldset class="flex flex-wrap gap-x-7 px-5 pt-3.5 max-sm:order-3 max-sm:flex-col max-sm:px-4 max-sm:pt-1 max-sm:pb-3">
      <legend class="sr-only">
        {{ t('atlasPage.views.label') }}
      </legend>
      <label
        v-for="id in ATLAS_VIEWS"
        :key="id"
        class="flex min-h-8 cursor-pointer items-center gap-2.5 max-sm:min-h-11"
        :class="{ 'font-medium': id === view }"
      >
        <input
          v-model="chosenView"
          type="radio"
          class="radio radio-primary radio-sm"
          :name="viewName"
          :value="id"
        >
        {{ t(`atlasPage.views.${id}`) }}
      </label>
    </fieldset>
    <p
      class="min-h-6 px-5 pt-0.5 text-base-content/70 max-lg:min-h-12 max-sm:min-h-19 max-[22.5rem]:min-h-24 max-sm:px-4 max-sm:pt-3 max-sm:text-sm"
      aria-live="polite"
    >
      <template v-if="selected && isNarrow(stage)">
        <strong class="font-semibold text-primary">{{ nameOf(selected.code) }}</strong>, {{ facts.join('. ') }}.
      </template>
      <template v-else>
        {{ summaryOf(view) }}
      </template>
    </p>

    <div
      ref="stageElement"
      class="relative h-[clamp(22rem,calc(100svh-17rem),45rem)] touch-pan-y select-none max-sm:h-[46svh]"
      :class="{ 'cursor-pointer': pointedCode }"
      @pointermove="point"
      @pointerleave="leaveStage"
      @click="toggle(codeAt($event))"
    >
      <svg
        class="size-full overflow-visible"
        :viewBox="`0 0 ${stage.width} ${stage.height}`"
        role="group"
        :aria-label="label"
      >
        <g
          v-if="moment.worldOpacity > 0"
          :opacity="moment.worldOpacity"
        >
          <path
            :d="map.sea"
            class="sea"
          />
          <path
            :d="land"
            class="world"
          />
          <path
            v-for="way in map.ways"
            v-show="showsWays || way.code === selected?.code"
            :key="way.code"
            :d="way.path"
            class="way"
            :class="{ 'is-selected': way.code === selected?.code }"
          />
          <path
            v-for="territory in map.territories"
            :key="territory.code"
            :d="territory.path"
            :data-code="territory.code"
            class="land in-world"
            :class="{ 'is-selected': territory.code === selected?.code, 'claimed': territory.claimed }"
          />
          <template
            v-for="mark in marks"
            :key="mark.code"
          >
            <circle
              v-if="mark.isSmall"
              :cx="mark.x"
              :cy="mark.y"
              r="5"
              class="mark"
              :class="{ 'is-selected': mark.code === selected?.code, 'is-missing': !mark.isDrawn }"
              :data-code="mark.code"
            />
          </template>
        </g>

        <g
          v-if="moment.framesOpacity > 0"
          :opacity="moment.framesOpacity"
        >
          <rect
            v-for="{ frame, rect } in frameRects"
            :key="frame.key"
            :x="rect.left"
            :y="rect.top"
            :width="rect.right - rect.left"
            :height="rect.bottom - rect.top"
            class="frame"
          />
        </g>

        <template
          v-for="frame in frames"
          :key="frame.key"
        >
          <g
            v-if="moment.placements.get(frame.key)!.opacity > 0"
            :transform="transformOf(moment.placements.get(frame.key)!)"
            :opacity="moment.placements.get(frame.key)!.opacity"
          >
            <path
              v-if="frame.ground"
              :d="frame.ground"
              :data-code="frame.leadCode"
              :opacity="1 - moment.framesOpacity"
              class="ground"
              :class="{ 'is-selected': frame.leadCode === selected?.code }"
            />
            <path
              v-for="territory in frame.territories"
              :key="territory.code"
              :d="territory.path"
              :data-code="territory.code"
              class="land"
              :class="{ 'is-selected': territory.code === selected?.code, 'claimed': territory.claimed }"
            />
          </g>
        </template>

        <template v-if="view === 'map' && !isMoving">
          <template
            v-for="{ frame, rect } in frameRects"
            :key="frame.key"
          >
            <rect
              v-if="!frame.isCrowded && frame.territories.length === 1 && frame.leadCode === selected?.code"
              :x="rect.left"
              :y="rect.top"
              :width="rect.right - rect.left"
              :height="rect.bottom - rect.top"
              class="chosen-frame"
            />
          </template>
        </template>

        <template v-if="!isMoving">
          <g
            v-for="(target, index) in viewTargets"
            :key="`${target.code}-${index}`"
            class="target"
            :class="{ 'is-selected': target.code === selected?.code }"
            :data-code="target.code"
            tabindex="0"
            role="button"
            :aria-pressed="target.code === keptCode"
            :aria-label="[target.name, target.label?.detail].filter(Boolean).join(', ')"
            @focus="focusTarget($event, target.code)"
            @keydown.enter.prevent="toggle(target.code)"
            @keydown.space.prevent="toggle(target.code)"
          >
            <rect
              :x="target.rect.left"
              :y="target.rect.top"
              :width="target.rect.right - target.rect.left"
              :height="target.rect.bottom - target.rect.top"
              class="target-box"
            />
            <template v-if="target.label">
              <line
                v-if="target.label.leader"
                :x1="target.label.leader[0]"
                :y1="target.label.leader[1]"
                :x2="target.label.leader[2]"
                :y2="target.label.leader[3]"
                class="leader"
              />
              <text :text-anchor="target.label.anchor">
                <tspan
                  v-for="(line, row) in target.label.lines"
                  :key="line"
                  :x="target.label.x"
                  :y="target.label.y + 12 + 14 * row"
                  class="label-name"
                  :class="{ 'is-small': target.label.isSmall }"
                >{{ line }}</tspan>
                <tspan
                  v-if="target.label.detail"
                  :x="target.label.x"
                  :y="target.label.y + 13 + 14 * target.label.lines.length"
                  class="label-detail"
                >{{ target.label.detail }}</tspan>
              </text>
            </template>
          </g>
        </template>
      </svg>

      <div
        v-if="showsCard"
        ref="card"
        class="card pointer-events-none absolute w-64 bg-base-100 px-3.5 py-3 text-sm shadow-lg"
        :style="cardPosition"
        role="status"
      >
        <strong class="text-base font-semibold">{{ nameOf(selected!.code) }}</strong>
        <span
          v-for="fact in facts"
          :key="fact"
        >{{ fact }}</span>
      </div>

      <div
        v-if="view === 'place' && worldError"
        class="absolute inset-x-4 bottom-4 flex flex-wrap items-center gap-2"
        @click.stop
      >
        <Alert
          type="error"
          size="sm"
          role="alert"
        >
          {{ errorMessage(worldError) }}
        </Alert>
        <button
          type="button"
          class="btn btn-sm"
          @click="loadWorld"
        >
          {{ t('atlases.preview.retry') }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
path,
rect,
circle,
line {
  vector-effect: non-scaling-stroke;
}

.land {
  fill: color-mix(in oklch, var(--color-base-content) 20%, var(--color-base-100));
  stroke: color-mix(in oklch, var(--color-base-content) 50%, var(--color-base-100));
  stroke-width: 0.6;
  stroke-linejoin: round;
}

.land.claimed {
  fill: color-mix(in oklch, var(--color-claimed) 45%, var(--color-base-100));
}

.land.in-world {
  fill: color-mix(in oklch, var(--color-base-content) 38%, var(--color-base-100));
  stroke-width: 0.4;
}

.land.in-world.claimed {
  fill: color-mix(in oklch, var(--color-claimed) 70%, var(--color-base-100));
}

.land.is-selected,
.land.in-world.is-selected {
  fill: color-mix(in srgb, var(--color-primary) 50%, var(--color-base-100));
  stroke: var(--color-primary);
}

.ground {
  --ground: color-mix(in oklch, var(--color-base-content) 6%, var(--color-base-100));
  fill: var(--ground);
  stroke: var(--ground);
  stroke-width: 16;
  stroke-linejoin: round;
}

.ground.is-selected {
  fill: var(--color-chosen);
  stroke: var(--color-chosen);
}

.frame {
  fill: none;
  stroke: color-mix(in oklch, var(--color-base-content) 28%, var(--color-base-100));
}

.chosen-frame {
  fill: color-mix(in srgb, var(--color-primary) 6%, transparent);
  stroke: var(--color-primary);
  stroke-width: 2;
  pointer-events: none;
}

.sea {
  fill: color-mix(in oklch, var(--color-base-content) 2%, var(--color-base-100));
}

.world {
  fill: color-mix(in oklch, var(--color-base-content) 11%, var(--color-base-100));
}

.way {
  fill: none;
  stroke: color-mix(in oklch, var(--color-base-content) 24%, var(--color-base-100));
  pointer-events: none;
}

.way.is-selected {
  stroke: var(--color-primary);
  stroke-width: 2;
}

.mark {
  fill: transparent;
  stroke: color-mix(in oklch, var(--color-base-content) 70%, var(--color-base-100));
  stroke-width: 1.4;
}

.mark.is-missing {
  stroke-dasharray: 2 2;
}

.mark.is-selected {
  stroke: var(--color-primary);
  stroke-width: 2.4;
}

.target {
  outline: none;
}

.target-box {
  fill: none;
  stroke: none;
  pointer-events: none;
}

.target:focus-visible .target-box {
  stroke: var(--color-primary);
  stroke-width: 3;
}

.leader {
  stroke: color-mix(in oklch, var(--color-base-content) 28%, var(--color-base-100));
}

text {
  cursor: pointer;
  paint-order: stroke;
  stroke: var(--color-base-100);
  stroke-width: 3.5px;
  stroke-linejoin: round;
}

.label-name {
  fill: var(--color-base-content);
  font-size: 13px;
  font-weight: 600;
}

.label-name.is-small {
  font-size: 12px;
}

.label-detail {
  fill: color-mix(in oklab, var(--color-base-content) 72%, transparent);
  font-size: 12px;
}

.target.is-selected tspan {
  fill: var(--color-primary);
}
</style>
