import type { Ref } from 'vue'
import type { AtlasFrame, AtlasViewId, Placement } from '@/core/atlas-views'
import { executeTransition, usePreferredReducedMotion } from '@vueuse/core'
import { computed, shallowRef, watch } from 'vue'
import { mixPlacements } from '@/core/atlas-views'

const DURATION_MS = 900

interface Moment {
  placements: Map<string, Placement>
  // The opacity of the frames and of the map of the world
  framesOpacity: number
  worldOpacity: number
}

const ease = (share: number) => share < 0.5 ? 4 * share ** 3 : 1 - (2 - 2 * share) ** 3 / 2

// The drawing of each frame on its way from a view to the next one. A new size of the stage or another map takes effect at once
export function usePlacementTransition(view: Ref<AtlasViewId>, frames: Ref<readonly AtlasFrame[]>, placements: Ref<Record<AtlasViewId, Map<string, Placement>>>) {
  const motion = usePreferredReducedMotion()
  const progress = shallowRef(1)
  const departure = shallowRef<Moment | null>(null)
  const destination = shallowRef(view.value)

  const arrival = computed((): Moment => ({
    placements: placements.value[destination.value],
    framesOpacity: destination.value === 'map' ? 1 : 0,
    worldOpacity: destination.value === 'place' ? 1 : 0,
  }))

  const moment = computed((): Moment => {
    const from = departure.value
    const to = arrival.value
    if (!from || progress.value >= 1) {
      return to
    }
    const share = ease(progress.value)
    const early = Math.min(1, progress.value / 0.45)
    // The drawings leave their place to the outlines of the world once they have reached them
    const late = Math.max(0, (progress.value - 0.55) / 0.45)
    const opacityShare = destination.value === 'place' ? late : early
    return {
      placements: new Map(frames.value.map(({ key, center }) => {
        const target = to.placements.get(key)!
        return [key, mixPlacements(from.placements.get(key) ?? target, target, center, share, opacityShare)]
      })),
      framesOpacity: from.framesOpacity + (to.framesOpacity - from.framesOpacity) * early,
      worldOpacity: from.worldOpacity + (to.worldOpacity - from.worldOpacity) * early,
    }
  })

  let run = 0
  watch(view, (next) => {
    const current = ++run
    // Before the destination changes, so that the departure is what the stage shows
    departure.value = moment.value
    destination.value = next
    if (motion.value === 'reduce') {
      progress.value = 1
      return
    }
    progress.value = 0
    void executeTransition(progress, 0, 1, { duration: DURATION_MS, abort: () => current !== run })
  }, { flush: 'sync' })

  watch(frames, () => {
    run++
    progress.value = 1
  })

  const isMoving = computed(() => progress.value < 1)
  return { moment, isMoving }
}
