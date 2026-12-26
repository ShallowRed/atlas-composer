import type { AtlasId, TerritoryCode } from '@/types/branded'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { openAtlasWithCartographer, territoriesWithContours } from '@/__tests__/composite-utils'
import { withSetup } from '@/__tests__/test-utils'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import { isInsetOf } from '@/core/zones'
import { useAppStore } from '@/stores/app'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useUIStore } from '@/stores/ui'
import { useInsetTracing } from '../useInsetTracing'

const FRANCE = 'france' as AtlasId
const METROPOLITAN = 'FR-MET' as TerritoryCode

describe('useInsetTracing', () => {
  beforeEach(async () => {
    await openAtlasWithCartographer(FRANCE)
    useGeoDataStore().territoriesData = territoriesWithContours(FRANCE)
    useAppStore().state = 'ready'
    withSetup(useSelectedTerritory).clearSelection()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  // An svg without screen matrix: a pixel of the screen is a unit of the canvas
  function setup() {
    const composite = useGeoDataStore().cartographer!.customComposite!
    composite.build(960, 500)
    const container = document.createElement('div')
    container.setPointerCapture = () => {}
    container.hasPointerCapture = () => true
    container.releasePointerCapture = () => {}
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.getScreenCTM = () => null
    container.append(svg)
    document.body.append(container)
    const tracing = withSetup(() => useInsetTracing({ container: ref(container), composite: () => composite }))
    useUIStore().startTracingInset()
    const at = ([x, y]: [number, number], type: string) => new PointerEvent(type, { pointerId: 1, button: 0, clientX: x, clientY: y })
    const trace = (from: [number, number], to: [number, number]) => {
      tracing.startTracing(at(from, 'pointerdown'))
      window.dispatchEvent(at(to, 'pointermove'))
      const drawn = svg.querySelector('.map-draft')
      window.dispatchEvent(at(to, 'pointerup'))
      return drawn
    }
    const onMap = (place: [number, number]) => composite.getSubProjectionData('FR-MET')!.projection(place) as [number, number]
    return { svg, tracing, at, trace, onMap }
  }

  const zones = () => useCompositionEntriesStore().zoneCodes

  it('adds the traced part of the map as an inset, selects it and gives its name to write', () => {
    const { svg, trace, onMap } = setup()

    expect(trace(onMap([1.45, 49.24]), onMap([3.56, 48.12]))).not.toBeNull()

    const [inset] = useCompositionEntriesStore().entries.filter(({ code }) => zones().includes(code))
    const [[west, south], [east, north]] = inset!.bounds!
    expect([west, south, east, north].map((value, index) => Math.abs(value - [1.45, 48.12, 3.56, 49.24][index]!) < 0.2)).toEqual([true, true, true, true])
    expect(isInsetOf(inset!, useAtlasStore().territory(METROPOLITAN))).toBe(true)
    expect(withSetup(useSelectedTerritory).selectedTerritory.value?.code).toBe(inset!.code)
    expect(useUIStore().namedZoneCode).toBe(inset!.code)
    expect(useUIStore().isTracingInset).toBe(false)
    expect(svg.querySelector('.map-draft')).toBeNull()
  })

  it.each<[string, (onMap: ReturnType<typeof setup>['onMap']) => [[number, number], [number, number]]]>([
    ['outside the maps', () => [[2, 2], [8, 8]]],
    ['too small', onMap => [onMap([2, 48]), [onMap([2, 48])[0] + 4, onMap([2, 48])[1] + 1]]],
  ])('keeps the tracing on with one message for rectangles %s', (_title, rectangle) => {
    const { trace, onMap } = setup()
    trace(...rectangle(onMap))
    trace(...rectangle(onMap))

    expect(zones()).toEqual([])
    expect(useUIStore().isTracingInset).toBe(true)
    expect(useUIStore().toasts).toHaveLength(1)
  })

  it('takes a move of less than 4 pixels as a click', () => {
    const { trace } = setup()

    expect(trace([400, 200], [402, 202])).toBeNull()
    expect(zones()).toEqual([])
    expect(useUIStore().toasts).toEqual([])
  })

  it('drops the rectangle of a gesture that the browser cancels, and traces the next one', () => {
    const { svg, tracing, at, trace, onMap } = setup()
    tracing.startTracing(at(onMap([1, 49]), 'pointerdown'))
    window.dispatchEvent(at(onMap([4, 47]), 'pointermove'))
    window.dispatchEvent(at(onMap([4, 47]), 'pointercancel'))
    window.dispatchEvent(at(onMap([4, 47]), 'pointerup'))
    expect(svg.querySelector('.map-draft')).toBeNull()
    expect(zones()).toEqual([])

    trace(onMap([1.45, 49.24]), onMap([3.56, 48.12]))
    expect(zones()).toHaveLength(1)
  })

  it('stops with Escape during the gesture, which then adds nothing', async () => {
    const { svg, tracing, at, onMap } = setup()
    await nextTick()
    tracing.startTracing(at(onMap([1, 49]), 'pointerdown'))
    window.dispatchEvent(at(onMap([4, 47]), 'pointermove'))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    window.dispatchEvent(at(onMap([4, 47]), 'pointerup'))

    expect(useUIStore().isTracingInset).toBe(false)
    expect(svg.querySelector('.map-draft')).toBeNull()
    expect(zones()).toEqual([])
  })

  it('stops when a territory is selected, and when another atlas opens', async () => {
    setup()
    const uiStore = useUIStore()
    withSetup(useSelectedTerritory).selectTerritory(METROPOLITAN)
    await nextTick()
    expect(uiStore.isTracingInset).toBe(false)

    withSetup(useSelectedTerritory).clearSelection()
    await nextTick()
    uiStore.startTracingInset()
    useAppStore().startLoadingAtlas()
    await nextTick()
    expect(uiStore.isTracingInset).toBe(false)
  })
})
