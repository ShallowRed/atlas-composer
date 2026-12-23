import type { AtlasId, TerritoryCode } from '@/types'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { startApplication } from '@/__tests__/composite-utils'
import { withSetup } from '@/__tests__/test-utils'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useParameterStore } from '@/stores/parameters'
import { useViewStore } from '@/stores/view'
import { useClipExtentEditor } from '../useClipExtentEditor'

const METROPOLITAN = 'FR-MET' as TerritoryCode

function pointer(type: string, clientX: number, clientY: number, extra: PointerEventInit = {}) {
  return new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, clientX, clientY, ...extra })
}

describe('useClipExtentEditor', () => {
  beforeEach(async () => {
    await startApplication('france' as AtlasId)
    useViewStore().setActiveTerritories([METROPOLITAN])
    useCompositionEntriesStore().setEntries([{ code: METROPOLITAN, name: 'France métropolitaine' }])
    withSetup(useSelectedTerritory).clearSelection()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    document.body.replaceChildren()
  })

  afterAll(() => {
    vi.unstubAllGlobals()
  })

  function setup(options: { editable?: boolean, scale?: number, coarse?: boolean } = {}) {
    const { editable = true, scale = 1, coarse = false } = options
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: coarse } as MediaQueryList)

    const container = document.createElement('div')
    container.setPointerCapture = () => {}
    container.hasPointerCapture = () => true
    container.releasePointerCapture = () => {}
    document.body.append(container)

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 960 500')
    svg.getScreenCTM = () => ({ a: scale, b: 0 }) as DOMMatrix
    container.append(svg)

    useGeoDataStore().cartographer = {
      customComposite: {
        getCompositionBorders: () => [
          { territoryCode: METROPOLITAN, bounds: [[170, 0], [690, 500]], point: [430, 250] },
        ],
      },
    } as never

    withSetup(useSelectedTerritory).selectTerritory(METROPOLITAN)
    const editableRef = ref(editable)
    const moveLabel = ref<string | null>(null)
    const editor = withSetup(() => useClipExtentEditor({
      container: ref(container),
      size: ref({ width: 960, height: 500 }),
      moveLabel,
      editable: editableRef,
    }))
    editor.renderSelection(svg)
    return { container, svg, editor, editableRef, moveLabel }
  }

  it('shows px units on the dimension badge and scales handle hit targets in screen pixels', () => {
    const desktop = setup({ scale: 1, coarse: false })
    expect(desktop.svg.querySelector('.selection-label')?.textContent).toBe('520 × 500 px')
    const desktopHit = desktop.svg.querySelector('.selection-handle[data-handle="6"] .selection-handle-hit')!
    expect(Number(desktopHit.getAttribute('width'))).toBeCloseTo(20, 3)

    const mobileTouch = setup({ scale: 0.5, coarse: true })
    const touchHit = mobileTouch.svg.querySelector('.selection-handle[data-handle="6"] .selection-handle-hit')!
    // At scale 0.5 (unit=2), 44 CSS px equals 88 canvas units
    expect(Number(touchHit.getAttribute('width'))).toBeCloseTo(88, 3)
  })

  it('tracks the active handle resize cursor while dragging and skips no-op store writes', () => {
    const { svg, editor } = setup()
    const parameterStore = useParameterStore()
    parameterStore.setTerritoryParameter(METROPOLITAN, 'pixelClipExtent', [-260, -250, 260, 250])
    const versionBefore = parameterStore.territoryParametersVersion

    const handle = svg.querySelector('.selection-handle[data-handle="6"]')!
    handle.dispatchEvent(pointer('pointerdown', 430, 500))

    expect(editor.isDraggingCorner.value).toBe(true)
    expect(editor.dragCursor.value).toBe('ns-resize')

    // Zero movement does not write to the store
    window.dispatchEvent(pointer('pointermove', 430, 500))
    expect(parameterStore.territoryParametersVersion).toBe(versionBefore)

    // Real movement updates bounds once, duplicate frame skips redundant write
    window.dispatchEvent(pointer('pointermove', 430, 480))
    const versionAfterMove = parameterStore.territoryParametersVersion
    expect(versionAfterMove).toBe(versionBefore + 1)
    expect(parameterStore.getEffectiveParameters(METROPOLITAN).pixelClipExtent).toEqual([-260, -250, 260, 230])

    window.dispatchEvent(pointer('pointermove', 430, 480))
    expect(parameterStore.territoryParametersVersion).toBe(versionAfterMove)

    window.dispatchEvent(pointer('pointerup', 430, 480))
    expect(editor.isDraggingCorner.value).toBe(false)
    expect(editor.dragCursor.value).toBeNull()
  })

  it('clears selection overlays when editable is false', () => {
    const { svg, editor, editableRef } = setup({ editable: true })
    expect(svg.querySelector('.map-selection')).not.toBeNull()

    editableRef.value = false
    editor.renderSelection(svg)
    expect(svg.querySelector('.map-selection')).toBeNull()
  })
})
