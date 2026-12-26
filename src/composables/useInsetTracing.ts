import type { Ref } from 'vue'
import type { CanvasRect } from '@/core/positioning'
import { useEventListener } from '@vueuse/core'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import { DRAG_THRESHOLD_PX } from '@/composables/useTerritoryCursor'
import { boxUnderRect } from '@/services/rendering/inset-tracing'
import { SelectionOverlayService } from '@/services/rendering/selection-overlay-service'
import { useCompositionStore } from '@/stores/composition'
import { useUIStore } from '@/stores/ui'

interface InsetTracingOptions {
  // The container of the map keeps the pointer while the render replaces the svg
  container: Ref<HTMLElement | undefined>
  composite: () => Parameters<typeof boxUnderRect>[1] | null | undefined
}

const FEEDBACK_MS = 4000

// The rectangle that the person traces on the map to enlarge a part of it
export function useInsetTracing({ container, composite }: InsetTracingOptions) {
  const compositionStore = useCompositionStore()
  const uiStore = useUIStore()
  const { selectedTerritory, selectTerritory } = useSelectedTerritory()
  const { t } = useI18n()

  const isTracing = computed(() => uiStore.isTracingInset)

  let draft: { pointerId: number, startClient: [number, number], start: [number, number], rect: CanvasRect | null } | null = null

  let feedback: string | null = null

  const mapSvg = () => container.value?.querySelector('svg') ?? null

  function drawDraft(svg: SVGSVGElement | null = mapSvg()) {
    if (svg) {
      SelectionOverlayService.drawDraft(svg, draft?.rect ?? null, SelectionOverlayService.canvasUnitOf(svg))
    }
  }

  function dropDraft() {
    if (draft && container.value?.hasPointerCapture(draft.pointerId)) {
      container.value.releasePointerCapture(draft.pointerId)
    }
    draft = null
    drawDraft()
  }

  function startTracing(event: PointerEvent) {
    const svg = mapSvg()
    if (!svg || draft || event.button !== 0) {
      return
    }
    event.preventDefault()
    container.value?.setPointerCapture(event.pointerId)
    draft = {
      pointerId: event.pointerId,
      startClient: [event.clientX, event.clientY],
      start: SelectionOverlayService.canvasPointOf(svg, event.clientX, event.clientY),
      rect: null,
    }
  }

  useEventListener(window, 'pointermove', (event) => {
    const svg = mapSvg()
    if (!svg || !draft || event.pointerId !== draft.pointerId) {
      return
    }
    const { startClient, start } = draft
    if (!draft.rect && Math.hypot(event.clientX - startClient[0], event.clientY - startClient[1]) < DRAG_THRESHOLD_PX) {
      return
    }
    const [x, y] = SelectionOverlayService.canvasPointOf(svg, event.clientX, event.clientY)
    draft.rect = { left: Math.min(start[0], x), top: Math.min(start[1], y), right: Math.max(start[0], x), bottom: Math.max(start[1], y) }
    drawDraft(svg)
  })

  useEventListener(window, 'pointerup', (event) => {
    if (!draft || event.pointerId !== draft.pointerId) {
      return
    }
    const { rect } = draft
    dropDraft()
    if (rect) {
      addInset(rect)
    }
  })

  useEventListener(window, 'pointercancel', (event) => {
    if (event.pointerId === draft?.pointerId) {
      dropDraft()
    }
  })

  useEventListener(document, 'keydown', (event) => {
    if (event.key === 'Escape') {
      uiStore.stopTracingInset()
    }
  })

  function addInset(rect: CanvasRect) {
    if (feedback) {
      uiStore.dismissToast(feedback)
      feedback = null
    }
    const view = composite()
    const box = view ? boxUnderRect(rect, view) : null
    if (!box) {
      feedback = uiStore.showToast(t('zones.inset.outsideMap'), 'warning', FEEDBACK_MS)
      return
    }
    uiStore.stopTracingInset()
    const code = compositionStore.addZone(box)
    uiStore.namedZoneCode = code
    selectTerritory(code)
  }

  watch([() => selectedTerritory.value !== null, () => compositionStore.zoneTracingDisabled], (stops) => {
    if (stops.includes(true)) {
      uiStore.stopTracingInset()
    }
  })

  watch(isTracing, (tracing) => {
    if (!tracing) {
      dropDraft()
    }
  })

  return { isTracing, startTracing, drawDraft }
}
