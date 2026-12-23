import type { Ref } from 'vue'
import type { AxisControl } from '@/core/parameters'
import type { FrameExtent, HandleIndex } from '@/core/positioning'
import type { TerritoryCode } from '@/types'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useProjectionConfig } from '@/composables/useProjectionConfig'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import { formatValue } from '@/core/parameters'
import { cornerHitSize, edgesBeyond, frameFromRect, frameHandles, resizeFrame, visiblePart } from '@/core/positioning'
import { SelectionOverlayService } from '@/services/rendering/selection-overlay-service'
import { useGeoDataStore } from '@/stores/geoData'
import { useParameterStore } from '@/stores/parameters'

interface ClipExtentEditorOptions {
  // The container of the map keeps the pointer while the render replaces the svg
  container: Ref<HTMLElement | undefined>
  // Size of the canvas that the composite is built on
  size: Ref<{ width: number, height: number }>
  // Position written while the territory moves, in place of the size of its frame
  moveLabel: Ref<string | null>
  editable?: Ref<boolean>
}

// Grabbing zones in CSS screen pixels: comfortable on desktop and touch-sized on coarse pointers
const MOUSE_HIT_SIZE = 20
const FINGER_HIT_SIZE = 44

export function useClipExtentEditor({ container, size, moveLabel, editable }: ClipExtentEditorOptions) {
  const geoDataStore = useGeoDataStore()
  const parameterStore = useParameterStore()
  const { selectedTerritory } = useSelectedTerritory()
  const { getTerritoryFamily } = useProjectionConfig()
  const { locale } = useI18n()

  const isEditable = computed(() => editable?.value ?? true)
  const isDraggingCorner = ref(false)
  const activeHandle = ref<HandleIndex | null>(null)
  const dragCursor = computed(() => activeHandle.value !== null ? SelectionOverlayService.cursorOf(activeHandle.value) : null)

  let drag: {
    code: TerritoryCode
    handle: HandleIndex
    pointerId: number
    startX: number
    startY: number
    unit: number
    start: FrameExtent
    last: FrameExtent
    moved: boolean
    controls: AxisControl[]
  } | null = null

  function frameOf(code: string) {
    return SelectionOverlayService.frameOf(geoDataStore.cartographer?.customComposite, code)
  }

  // The frame of a territory whose family declares it, as the panel shows its fields
  function frameControlsOf(code: TerritoryCode) {
    return parameterStore.getAxisControls(getTerritoryFamily(code), 'pixelClipExtent')
  }

  function renderSelection(svg: SVGSVGElement) {
    if (!isEditable.value) {
      SelectionOverlayService.clearSelection(svg)
      return
    }
    const code = selectedTerritory.value?.code as TerritoryCode | undefined
    const controls = code ? frameControlsOf(code) : undefined
    const rect = controls && code ? frameOf(code)?.rect : null
    const visible = rect && visiblePart(rect, size.value)
    if (!code || !controls || !rect || !visible) {
      SelectionOverlayService.clearSelection(svg)
      return
    }

    const unit = SelectionOverlayService.canvasUnitOf(svg)
    const screenHitSize = window.matchMedia?.('(pointer: coarse)').matches ? FINGER_HIT_SIZE : MOUSE_HIT_SIZE
    const hitSize = screenHitSize * unit
    const beyond = edgesBeyond(rect, size.value)
    const { format, symbol } = controls[0]!
    const unitSuffix = symbol ? ` ${symbol}` : ''
    const label = moveLabel.value
      ?? `${formatValue(rect.right - rect.left, format, locale.value)} × ${formatValue(rect.bottom - rect.top, format, locale.value)}${unitSuffix}`

    SelectionOverlayService.drawSelection(svg, {
      visible,
      beyond,
      handles: frameHandles(visible, beyond, hitSize),
      cornerHitSize: cornerHitSize(visible, hitSize) / unit,
      sideHitSize: screenHitSize,
      label,
      canvas: size.value,
      unit,
      onHandlePointerDown: (event, handle) => startCornerDrag(event, svg, code, controls, handle),
    })
  }

  // A territory without its own frame starts from the rectangle that the map shows
  function startFrameOf(code: TerritoryCode): FrameExtent | null {
    const parameters = parameterStore.getEffectiveParameters(code)
    if (parameters.pixelClipExtent) {
      return parameters.pixelClipExtent
    }
    const frame = frameOf(code)
    return frame && frameFromRect(frame.rect, frame.point)
  }

  function startCornerDrag(event: PointerEvent, svg: SVGSVGElement, code: TerritoryCode, controls: AxisControl[], handle: HandleIndex) {
    if (!isEditable.value) {
      return
    }
    const start = startFrameOf(code)
    if (!start || event.button !== 0) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    container.value?.setPointerCapture(event.pointerId)
    drag = {
      code,
      handle,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      unit: SelectionOverlayService.canvasUnitOf(svg),
      start,
      last: start,
      moved: false,
      controls,
    }
    activeHandle.value = handle
    isDraggingCorner.value = true
    window.addEventListener('pointermove', handleCornerMove)
    window.addEventListener('pointerup', stopCornerDrag)
    window.addEventListener('pointercancel', stopCornerDrag)
  }

  function handleCornerMove(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) {
      return
    }
    // A handle applies the move to the real edge, even when the edge lies beyond the canvas
    const dx = Math.round((event.clientX - drag.startX) * drag.unit)
    const dy = Math.round((event.clientY - drag.startY) * drag.unit)
    if (dx === 0 && dy === 0 && !drag.moved) {
      return
    }
    const next = resizeFrame(drag.start, drag.handle, dx, dy, drag.controls, event.altKey)
    if (next.every((value, index) => value === drag!.last[index])) {
      return
    }
    drag.moved = true
    drag.last = next
    parameterStore.setTerritoryParameter(drag.code, 'pixelClipExtent', next)
  }

  function stopCornerDrag(event?: PointerEvent) {
    if (event && drag && event.pointerId !== drag.pointerId) {
      return
    }
    if (drag && container.value?.hasPointerCapture(drag.pointerId)) {
      container.value.releasePointerCapture(drag.pointerId)
    }
    drag = null
    activeHandle.value = null
    isDraggingCorner.value = false
    window.removeEventListener('pointermove', handleCornerMove)
    window.removeEventListener('pointerup', stopCornerDrag)
    window.removeEventListener('pointercancel', stopCornerDrag)
  }

  function cleanup() {
    stopCornerDrag()
  }

  return {
    isDraggingCorner,
    dragCursor,
    renderSelection,
    cleanup,
  }
}
