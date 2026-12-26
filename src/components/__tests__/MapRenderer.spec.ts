import type { Ref, ShallowRef } from 'vue'
import type { useMapRender } from '@/composables/useMapRender'
import type { AtlasId, TerritoryCode } from '@/types'
import { mount } from '@vue/test-utils'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { openAtlasWithCartographer, startApplication } from '@/__tests__/composite-utils'
import { withSetup } from '@/__tests__/test-utils'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import { err, ok } from '@/core/types/result'
import i18n from '@/i18n'
import { cachedBasemap, renderBasemap } from '@/services/rendering/basemap-renderer'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useTelemetryStore } from '@/stores/telemetry'
import { useUIStore } from '@/stores/ui'
import { useViewStore } from '@/stores/view'
import MapRenderer from '../MapRenderer.vue'

const METROPOLITAN = 'FR-MET' as TerritoryCode
const GUIANA = 'FR-GF' as TerritoryCode

vi.mock('@/services/rendering/basemap-renderer', () => ({ renderBasemap: vi.fn(), cachedBasemap: vi.fn() }))

const editor = vi.hoisted(() => ({
  renderSelection: vi.fn(),
  moveLabel: null as Ref<string | null> | null,
  dragCursor: null as Ref<string | null> | null,
}))

const render = vi.hoisted(() => ({
  map: null as ReturnType<typeof useMapRender> | null,
  realRenderSvg: null as (() => Promise<SVGSVGElement | null>) | null,
  realApplyBasemap: null as ((svg: SVGSVGElement) => void) | null,
  renderSvg: vi.fn<() => Promise<SVGSVGElement | null>>(),
  applyBasemap: vi.fn<(svg: SVGSVGElement) => void>(),
}))

// The test sets the state of the basemap and counts the renders
vi.mock('@/composables/useMapRender', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/composables/useMapRender')>()
  return {
    useMapRender: () => {
      const instance = original.useMapRender()
      render.map = instance
      render.realRenderSvg = instance.renderSvg
      render.realApplyBasemap = instance.applyBasemap
      return { ...instance, renderSvg: render.renderSvg, applyBasemap: render.applyBasemap }
    },
  }
})

// The test reads the label that the map passes to the editor and the redraws of the selection
vi.mock('@/composables/useClipExtentEditor', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/composables/useClipExtentEditor')>()
  return {
    useClipExtentEditor: (options: Parameters<typeof original.useClipExtentEditor>[0]) => {
      editor.moveLabel = options.moveLabel
      const instance = original.useClipExtentEditor(options)
      editor.dragCursor = ref<string | null>(null)
      return { ...instance, dragCursor: editor.dragCursor, renderSelection: editor.renderSelection }
    },
  }
})

describe('mapRenderer', () => {
  beforeEach(async () => {
    await startApplication('france' as AtlasId)
    useUIStore().basemap = 'none'
    useViewStore().setActiveTerritories([METROPOLITAN, GUIANA])
    useCompositionEntriesStore().setEntries([
      { code: METROPOLITAN, name: 'France métropolitaine' },
      { code: GUIANA, name: 'Guyane' },
    ])
    vi.mocked(cachedBasemap).mockResolvedValue(null)
    vi.mocked(renderBasemap).mockResolvedValue(ok({ image: new Blob(), missingTiles: 0 }))
    render.renderSvg.mockImplementation(async () => render.realRenderSvg ? render.realRenderSvg() : null)
    render.applyBasemap.mockImplementation((svg: SVGSVGElement) => render.realApplyBasemap?.(svg))
    withSetup(useSelectedTerritory).clearSelection()
    editor.renderSelection.mockClear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })

  // startApplication reads the configurations through a stubbed fetch
  afterAll(() => {
    vi.unstubAllGlobals()
  })

  it('redraws the selection when a move of the territory ends', async () => {
    const wrapper = mount(MapRenderer, { global: { plugins: [i18n] } })
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    wrapper.find('.map-plot').element.append(svg)
    editor.moveLabel!.value = 'X 10 px · Y 20 px'
    await nextTick()
    editor.renderSelection.mockClear()

    editor.moveLabel!.value = null
    await nextTick()

    expect(editor.renderSelection).toHaveBeenCalledWith(svg)
    wrapper.unmount()
  })

  it('reports the exception of a render', async () => {
    const unexpected = new Error('Unknown projection')
    const reportError = vi.spyOn(useTelemetryStore(), 'reportError')
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    useGeoDataStore().cartographer = {} as never
    render.renderSvg.mockRejectedValueOnce(unexpected)

    const wrapper = mount(MapRenderer, { global: { plugins: [i18n] } })

    await vi.waitFor(() => expect(reportError.mock.calls).toEqual([[unexpected]]))
    wrapper.unmount()
  })

  describe('outlines of the territories', () => {
    const LOADED = ok({ image: new Blob(), missingTiles: 0 })
    const PARTIAL = ok({ image: new Blob(), missingTiles: 3 })
    const FAILED = err({ code: 'BASEMAP_TILES_FAILED', missingTiles: 3 } as const)

    it.each([
      ['off, over a loaded basemap', { showOutlines: false, basemap: 'relief', loading: false, result: LOADED }, true],
      ['off, over a basemap with missing tiles', { showOutlines: false, basemap: 'relief', loading: false, result: PARTIAL }, true],
      ['off, while a basemap loads', { showOutlines: false, basemap: 'relief', loading: true, result: LOADED }, false],
      ['off, after an error', { showOutlines: false, basemap: 'relief', loading: false, result: FAILED }, false],
      ['off, before any basemap', { showOutlines: false, basemap: 'relief', loading: false, result: null }, false],
      ['off, without a basemap', { showOutlines: false, basemap: 'none', loading: false, result: LOADED }, false],
      ['on, over a loaded basemap', { showOutlines: true, basemap: 'relief', loading: false, result: LOADED }, false],
    ] as const)('%s', async (_name, { showOutlines, basemap, loading, result }, hidden) => {
      render.renderSvg.mockResolvedValue(null)
      render.applyBasemap.mockImplementation(() => {})
      const wrapper = mount(MapRenderer, { global: { plugins: [i18n] } })
      const map = render.map!
      useUIStore().$patch({ showOutlines, basemap })
      ;(map.basemapLoading as ShallowRef<boolean>).value = loading
      map.basemapResult.value = result
      await nextTick()

      expect(wrapper.get('.map-plot').classes('map-plot--without-outlines')).toBe(hidden)
      wrapper.unmount()
    })

    it('hides them without another render of the map or of its basemap', async () => {
      vi.useFakeTimers()
      render.renderSvg.mockResolvedValue(null)
      render.applyBasemap.mockImplementation(() => {})
      useGeoDataStore().cartographer = {} as never
      const wrapper = mount(MapRenderer, { global: { plugins: [i18n] } })
      wrapper.find('.map-plot').element.append(document.createElementNS('http://www.w3.org/2000/svg', 'svg'))
      await vi.runAllTimersAsync()
      const map = render.map!
      map.basemapResult.value = LOADED
      useUIStore().basemap = 'relief'
      await vi.runAllTimersAsync()
      render.renderSvg.mockClear()
      useGeoDataStore().renderKey++
      await vi.runAllTimersAsync()
      expect(render.renderSvg).toHaveBeenCalledOnce()
      render.renderSvg.mockClear()
      render.applyBasemap.mockClear()

      useUIStore().showOutlines = false
      await vi.runAllTimersAsync()

      expect(wrapper.get('.map-plot').classes('map-plot--without-outlines')).toBe(true)
      expect(render.renderSvg).not.toHaveBeenCalled()
      expect(render.applyBasemap).not.toHaveBeenCalled()
      wrapper.unmount()
      vi.useRealTimers()
    })
  })

  it('applies role="application" only when editable with an active territory, and disables editing when editable is false', async () => {
    const wrapper = mount(MapRenderer, { global: { plugins: [i18n] } })
    const plot = wrapper.find('.map-plot')

    expect(plot.attributes('role')).toBe('region')
    expect(plot.attributes('tabindex')).toBe('0')
    expect(plot.classes()).toContain('map-plot--editable')

    const { selectTerritory, selectedTerritory } = withSetup(useSelectedTerritory)
    selectTerritory(METROPOLITAN)
    await nextTick()
    expect(selectedTerritory.value?.code).toBe(METROPOLITAN)
    expect(plot.attributes('role')).toBe('application')

    await wrapper.setProps({ editable: false })
    await nextTick()
    expect(plot.attributes('role')).toBe('img')
    expect(plot.attributes('tabindex')).toBeUndefined()
    expect(plot.classes()).not.toContain('map-plot--editable')

    // Clicking a territory in read-only mode does not change selection
    const target = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    target.setAttribute('data-territory', GUIANA)
    plot.element.append(target)
    target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    expect(selectedTerritory.value?.code).toBe(METROPOLITAN)

    wrapper.unmount()
  })

  it('announces keyboard arrow nudges in an sr-only aria-live="polite" region', async () => {
    const wrapper = mount(MapRenderer, { global: { plugins: [i18n] } })
    const { selectTerritory } = withSetup(useSelectedTerritory)
    selectTerritory(METROPOLITAN)
    await nextTick()

    await wrapper.find('.map-plot').trigger('keydown', { key: 'ArrowRight', shiftKey: true })
    await nextTick()

    const liveRegion = wrapper.find('.sr-only[aria-live="polite"]')
    expect(liveRegion.exists()).toBe(true)
    expect(liveRegion.text()).toContain('X 10 px')
    expect(liveRegion.text()).toContain('Y 0 px')

    wrapper.unmount()
  })

  it('preserves the active handle resize cursor during corner drags', async () => {
    const wrapper = mount(MapRenderer, { global: { plugins: [i18n] } })
    const plot = wrapper.find('.map-plot')

    editor.dragCursor!.value = 'nwse-resize'
    await nextTick()
    expect((plot.element as HTMLElement).style.cursor).toBe('nwse-resize')

    editor.dragCursor!.value = null
    await nextTick()
    expect((plot.element as HTMLElement).style.cursor).toBe('default')

    wrapper.unmount()
  })

  it('gates map-loading on the initial render only, renders accessible alerts/status notes, and redraws overlays in place', async () => {
    vi.useFakeTimers()
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const render = vi.fn(async () => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      svg.setAttribute('viewBox', '0 0 960 500')
      return { svg, frames: [] }
    })
    useGeoDataStore().cartographer = {
      customComposite: { getCompositionBorders: () => [], getAllSubProjectionData: () => [] },
      render,
    } as never

    const wrapper = mount(MapRenderer, { global: { plugins: [i18n] } })
    expect(wrapper.find('.map-plot').classes()).toContain('map-loading')

    await vi.runAllTimersAsync()
    await nextTick()
    expect(render).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.map-plot').classes()).toContain('map-ready')
    expect(wrapper.find('.map-plot').classes()).not.toContain('map-loading')

    // Toggling map limits redraws overlays in place without re-running cartographer.render()
    const uiStore = useUIStore()
    uiStore.showMapLimits = true
    await nextTick()
    await vi.runAllTimersAsync()
    expect(render).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.map-plot svg .map-limits').exists()).toBe(true)

    // Basemap missing-tiles feedback uses role="status"; basemap errors use role="alert"
    vi.mocked(renderBasemap).mockResolvedValue(ok({ image: new Blob(), missingTiles: 2 }))
    uiStore.basemap = 'streets'
    await nextTick()
    await vi.runAllTimersAsync()
    await nextTick()
    expect(wrapper.find('.map-frame p[role="status"]').exists()).toBe(true)

    vi.mocked(renderBasemap).mockResolvedValue(err({ code: 'BASEMAP_TILES_FAILED', missingTiles: 4 }))
    uiStore.basemap = 'imagery'
    await nextTick()
    await vi.runAllTimersAsync()
    await nextTick()
    expect(wrapper.find('.map-frame p[role="alert"]').exists()).toBe(true)
    uiStore.basemap = 'none'
    await nextTick()

    // Subsequent render stays visible while in flight (never flashes map-loading back on)
    let resolveNext!: (value: { svg: SVGSVGElement, frames: [] }) => void
    render.mockImplementationOnce(() => new Promise((resolve) => {
      resolveNext = resolve
    }))
    useGeoDataStore().renderKey++
    await nextTick()
    await vi.advanceTimersByTimeAsync(50)
    expect(wrapper.find('.map-plot').classes()).not.toContain('map-loading')

    const nextSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    nextSvg.setAttribute('viewBox', '0 0 960 500')
    resolveNext({ svg: nextSvg, frames: [] })
    await vi.runAllTimersAsync()
    await nextTick()

    // Render errors display an accessible alert with a retry button
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render.mockRejectedValueOnce(new Error('Projection failed'))
    useGeoDataStore().renderKey++
    await nextTick()
    await vi.runAllTimersAsync()
    await nextTick()

    const alert = wrapper.find('[role="alert"]')
    expect(alert.exists()).toBe(true)
    expect(alert.text()).toContain('Projection failed')
    expect(wrapper.find('[aria-live="polite"]').exists()).toBe(true)

    wrapper.unmount()
  })

  it('gives the pointer to the tracing of an inset, over a map whose frames cannot be selected', async () => {
    const wrapper = mount(MapRenderer, { global: { plugins: [i18n] } })
    const plot = wrapper.find('.map-plot')
    const territory = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    territory.setAttribute('data-territory', GUIANA)
    plot.element.append(territory)
    const { selectedTerritory } = withSetup(useSelectedTerritory)
    const uiStore = useUIStore()

    uiStore.startTracingInset()
    await nextTick()
    territory.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    expect(selectedTerritory.value).toBeNull()
    expect((plot.element as HTMLElement).style.cursor).toBe('crosshair')
    expect((plot.element as HTMLElement).style.touchAction).toBe('none')

    uiStore.stopTracingInset()
    await nextTick()
    territory.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    expect(selectedTerritory.value?.code).toBe(GUIANA)
    expect((plot.element as HTMLElement).style.cursor).toBe('default')
    wrapper.unmount()
  })

  it('takes the frames away from the pointer while an inset is traced', async () => {
    await openAtlasWithCartographer('france' as AtlasId)
    useGeoDataStore().cartographer!.customComposite!.build(960, 500)
    const wrapper = mount(MapRenderer, { global: { plugins: [i18n] } })
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    wrapper.find('.map-plot').element.append(svg)
    const frames = () => svg.querySelectorAll('.border-zone-overlay').length
    const uiStore = useUIStore()

    uiStore.startTracingInset()
    await nextTick()
    uiStore.stopTracingInset()
    await nextTick()
    expect(frames()).toBeGreaterThan(0)

    uiStore.startTracingInset()
    await nextTick()
    expect(frames()).toBe(0)

    const nextSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    nextSvg.setAttribute('viewBox', '0 0 960 500')
    render.renderSvg.mockResolvedValue(nextSvg)
    uiStore.basemap = 'none'
    useGeoDataStore().renderKey++
    await vi.waitFor(() => expect(nextSvg.parentElement).not.toBeNull())
    expect(nextSvg.querySelectorAll('.border-zone-overlay')).toHaveLength(0)
    wrapper.unmount()
  })
})
