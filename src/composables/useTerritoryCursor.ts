import type { Ref } from 'vue'
import type { AxisControl } from '@/core/parameters'
import type { FrameOfTerritories } from '@/core/positioning'
import type { CompositionFrames } from '@/services/rendering/selection-overlay-service'
import type { TerritoryCode } from '@/types'
import { select } from 'd3'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useProjectionConfig } from '@/composables/useProjectionConfig'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import { useTerritoryData } from '@/composables/useTerritoryData'
import { useTerritoryNames } from '@/composables/useTerritoryNames'
import { formatValue, parameterRegistry } from '@/core/parameters'
import { framesOfTerritories, moveOffset, nearestTerritory } from '@/core/positioning'
import { SelectionOverlayService } from '@/services/rendering/selection-overlay-service'
import { useParameterStore } from '@/stores/parameters'
import { useUIStore } from '@/stores/ui'

interface TerritoryCursorOptions {
  // The container of the map keeps the pointer while the render replaces the svg
  container: Ref<HTMLElement | undefined>
  editable?: Ref<boolean>
}

// Minimum pointer travel in screen pixels before committing a drag, so clicking to select never nudges a territory
export const DRAG_THRESHOLD_PX = 4
// Duration the position badge remains visible after a keyboard arrow nudge
const NUDGE_LABEL_DURATION = 1200

export function useTerritoryCursor({ container, editable }: TerritoryCursorOptions) {
  const parameterStore = useParameterStore()
  const uiStore = useUIStore()
  const { selectedTerritory } = useSelectedTerritory()
  const { getTerritoryFamily } = useProjectionConfig()
  const { territories } = useTerritoryData()
  const { territoryName } = useTerritoryNames()
  const { locale } = useI18n()

  const isEditable = computed(() => editable?.value ?? true)
  const isDragging = ref(false)
  const hoveredFrame = ref<FrameOfTerritories | null>(null)
  const hoveredCode = ref<TerritoryCode | null>(null)
  // Position written near the selected frame while the territory moves
  const moveLabel = ref<string | null>(null)
  // Screen-reader announcement updated on keyboard arrow nudges
  const announcement = ref('')

  let currentFrames: FrameOfTerritories[] = []
  let nudgeTimer: ReturnType<typeof setTimeout> | null = null
  let drag: {
    code: TerritoryCode
    pointerId: number
    startX: number
    startY: number
    unit: number
    startOffset: [number, number]
    lastOffset: [number, number]
    controls: AxisControl[]
    activated: boolean
  } | null = null

  watch(() => selectedTerritory.value?.code, () => {
    if (!drag?.activated) {
      clearNudgeTimer()
      moveLabel.value = null
    }
    const svg = container.value?.querySelector('svg')
    if (svg) {
      showHover(svg)
    }
  })

  watch(() => uiStore.hoveredTerritoryCode, () => {
    if (hoveredFrame.value) {
      return
    }
    const svg = container.value?.querySelector('svg')
    if (svg) {
      showHover(svg)
    }
  })

  function nameOf(code: string): string {
    return territories.value.find(territory => territory.code === code)?.name ?? territoryName(code, code)
  }

  function formatMoveLabel(x: number, y: number, controls: readonly AxisControl[]): string {
    const xSuffix = controls[0]!.symbol ? ` ${controls[0]!.symbol}` : ''
    const ySuffix = controls[1]!.symbol ? ` ${controls[1]!.symbol}` : ''
    return `X ${formatValue(x, controls[0]!.format, locale.value)}${xSuffix} · Y ${formatValue(y, controls[1]!.format, locale.value)}${ySuffix}`
  }

  function clearNudgeTimer() {
    if (nudgeTimer) {
      clearTimeout(nudgeTimer)
      nudgeTimer = null
    }
  }

  function showHover(svg: SVGSVGElement) {
    if (!isEditable.value || isDragging.value) {
      SelectionOverlayService.drawHover(svg, null, 1)
      return
    }
    const externalCode = uiStore.hoveredTerritoryCode
    const frame = hoveredFrame.value
      ?? (externalCode ? currentFrames.find(candidate => candidate.territoryCodes.includes(externalCode)) ?? null : null)
    const selectedCode = selectedTerritory.value?.code
    const rect = frame && !(selectedCode && frame.territoryCodes.includes(selectedCode)) ? frame.rect : null
    const code = hoveredFrame.value
      ? (hoveredCode.value ?? (frame?.territoryCodes[0] as TerritoryCode | undefined))
      : externalCode
    const label = rect && code ? nameOf(code) : null
    SelectionOverlayService.drawHover(svg, rect, SelectionOverlayService.canvasUnitOf(svg), label)
  }

  // The territory of the frame under the pointer; in a frame that several territories share, the territory whose shape is nearest to the pointer
  function territoryUnderPointer(event: PointerEvent): TerritoryCode | null {
    const overlay = (event.target as Element | null)?.closest?.('.border-zone-overlay')
    const svg = overlay?.closest('svg')
    if (!overlay || !svg) {
      return null
    }
    const { territoryCodes: [first, ...others], rect } = select<Element, FrameOfTerritories>(overlay).datum()
    if (others.length === 0) {
      return first as TerritoryCode
    }
    const point = SelectionOverlayService.canvasPointOf(svg, event.clientX, event.clientY)
    const shapeOf = (code: string) => SelectionOverlayService.shapeOf(svg, code, point, rect)
    return nearestTerritory(point, [shapeOf(first), ...others.map(shapeOf)], selectedTerritory.value?.code) as TerritoryCode
  }

  // The position of a territory whose family declares it, as the panel shows its fields
  function offsetControlsOf(code: TerritoryCode) {
    return parameterStore.getAxisControls(getTerritoryFamily(code), 'translateOffset')
  }

  function offsetOf(code: TerritoryCode): [number, number] {
    return parameterStore.getEffectiveParameters(code).translateOffset ?? parameterRegistry.getDefaultValue('translateOffset')
  }

  // The arrows of the keyboard move the selected territory by whole pixels of the canvas
  function moveBy(code: TerritoryCode, dx: number, dy: number) {
    if (!isEditable.value) {
      return
    }
    const controls = offsetControlsOf(code)
    if (!controls) {
      return
    }
    const current = offsetOf(code)
    const [x, y] = moveOffset(current, dx, dy, controls)
    if (x === current[0] && y === current[1]) {
      return
    }
    const label = formatMoveLabel(x, y, controls)
    moveLabel.value = label
    announcement.value = `${nameOf(code)}: ${label}`
    clearNudgeTimer()
    nudgeTimer = setTimeout(() => {
      nudgeTimer = null
      if (!drag?.activated) {
        moveLabel.value = null
      }
    }, NUDGE_LABEL_DURATION)
    parameterStore.setTerritoryParameter(code, 'translateOffset', [x, y])
  }

  function startDrag(event: PointerEvent, code: TerritoryCode) {
    if (!isEditable.value) {
      return
    }
    const svg = (event.target as Element).closest('svg')
    const controls = offsetControlsOf(code)
    if (!svg || !controls || event.button !== 0) {
      return
    }
    event.preventDefault()
    container.value?.setPointerCapture(event.pointerId)
    const startOffset = offsetOf(code)
    drag = {
      code,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      // Read once: the render replaces the svg at each move
      unit: SelectionOverlayService.canvasUnitOf(svg),
      startOffset,
      lastOffset: startOffset,
      controls,
      activated: false,
    }
    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', stopDrag)
    window.addEventListener('pointercancel', stopDrag)
  }

  function handlePointerMove(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) {
      return
    }
    const screenDx = event.clientX - drag.startX
    const screenDy = event.clientY - drag.startY
    if (!drag.activated) {
      if (Math.hypot(screenDx, screenDy) < DRAG_THRESHOLD_PX) {
        return
      }
      drag.activated = true
      isDragging.value = true
      clearNudgeTimer()
      const previousHovered = hoveredCode.value
      hoveredFrame.value = null
      hoveredCode.value = null
      if (previousHovered) {
        uiStore.clearHoveredTerritory(previousHovered)
      }
      const currentSvg = container.value?.querySelector('svg')
      if (currentSvg) {
        SelectionOverlayService.drawHover(currentSvg, null, 1)
      }
    }
    // The territory moves by whole pixels of the canvas
    const dx = Math.round(screenDx * drag.unit)
    const dy = Math.round(screenDy * drag.unit)
    const [x, y] = moveOffset(drag.startOffset, dx, dy, drag.controls, event.shiftKey)
    moveLabel.value = formatMoveLabel(x, y, drag.controls)
    if (x === drag.lastOffset[0] && y === drag.lastOffset[1]) {
      return
    }
    drag.lastOffset = [x, y]
    parameterStore.setTerritoryParameter(drag.code, 'translateOffset', [x, y])
  }

  function stopDrag(event?: PointerEvent) {
    if (event && drag && event.pointerId !== drag.pointerId) {
      return
    }
    if (drag && container.value?.hasPointerCapture(drag.pointerId)) {
      container.value.releasePointerCapture(drag.pointerId)
    }
    const wasDragging = drag?.activated ?? false
    drag = null
    isDragging.value = false
    if (wasDragging) {
      moveLabel.value = null
    }
    window.removeEventListener('pointermove', handlePointerMove)
    window.removeEventListener('pointerup', stopDrag)
    window.removeEventListener('pointercancel', stopDrag)
  }

  function removeBorderZoneOverlays(svg: SVGSVGElement) {
    const svgSelection = select(svg)
    svgSelection.selectAll('.border-zone-overlays').remove()
    currentFrames = []
    const previousHovered = hoveredCode.value
    hoveredFrame.value = null
    hoveredCode.value = null
    if (previousHovered) {
      uiStore.clearHoveredTerritory(previousHovered)
    }
    SelectionOverlayService.drawHover(svg, null, 1)
    svgSelection.selectAll('path[data-territory]').style('pointer-events', 'none')
  }

  // Transparent rectangles over the frames take the pointer for the territories
  function createBorderZoneOverlays(svg: SVGSVGElement, customComposite: CompositionFrames) {
    if (!isEditable.value) {
      removeBorderZoneOverlays(svg)
      return
    }

    const frames = framesOfTerritories(customComposite.getCompositionBorders())
    currentFrames = frames
    const svgSelection = select(svg)
    svgSelection.selectAll('.border-zone-overlays').remove()

    const overlays = svgSelection.append('g')
      .attr('class', 'border-zone-overlays')
      .selectAll<SVGRectElement, FrameOfTerritories>('rect')
      .data(frames)
      .join('rect')
      .attr('class', 'border-zone-overlay')
      .attr('x', ({ rect }) => rect.left)
      .attr('y', ({ rect }) => rect.top)
      .attr('width', ({ rect }) => rect.right - rect.left)
      .attr('height', ({ rect }) => rect.bottom - rect.top)
      .style('fill', 'transparent')
      .style('cursor', 'grab')
      .on('pointerdown', (event: PointerEvent) => {
        const code = territoryUnderPointer(event)
        if (code) {
          startDrag(event, code)
        }
      })
      .on('pointerenter', (event: PointerEvent, frame) => {
        hoveredFrame.value = frame
        const code = territoryUnderPointer(event) ?? (frame.territoryCodes[0] as TerritoryCode)
        hoveredCode.value = code
        uiStore.setHoveredTerritory(code)
        if (frame.territoryCodes.length > 1) {
          select(event.currentTarget as SVGRectElement).select('title').text(nameOf(code))
        }
        showHover(svg)
      })
      .on('pointermove', (event: PointerEvent, frame) => {
        if (frame.territoryCodes.length <= 1 || isDragging.value) {
          return
        }
        const nextCode = territoryUnderPointer(event) ?? (frame.territoryCodes[0] as TerritoryCode)
        if (nextCode !== hoveredCode.value) {
          hoveredCode.value = nextCode
          uiStore.setHoveredTerritory(nextCode)
          select(event.currentTarget as SVGRectElement).select('title').text(nameOf(nextCode))
          showHover(svg)
        }
      })
      .on('pointerleave', () => {
        const previousHovered = hoveredCode.value
        hoveredFrame.value = null
        hoveredCode.value = null
        if (previousHovered) {
          uiStore.clearHoveredTerritory(previousHovered)
        }
        showHover(svg)
      })

    overlays.append('title')
      .text(frame => frame.territoryCodes.map(nameOf).join(' · '))

    svgSelection.selectAll('path[data-territory]').style('pointer-events', 'none')
    if (uiStore.hoveredTerritoryCode) {
      showHover(svg)
    }
  }

  function cleanup() {
    clearNudgeTimer()
    stopDrag()
    currentFrames = []
    const previousHovered = hoveredCode.value
    hoveredFrame.value = null
    hoveredCode.value = null
    if (previousHovered) {
      uiStore.clearHoveredTerritory(previousHovered)
    }
    moveLabel.value = null
    announcement.value = ''
  }

  return {
    isDragging,
    moveLabel,
    announcement,
    createBorderZoneOverlays,
    removeBorderZoneOverlays,
    territoryUnderPointer,
    moveBy,
    cleanup,
  }
}
