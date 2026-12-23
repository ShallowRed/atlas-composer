import type { AtlasId, TerritoryCode } from '@/types/branded'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startApplication } from '@/__tests__/composite-utils'
import { err, ok } from '@/core/types/result'
import i18n from '@/i18n'
import { PresetLoader } from '@/services/presets/preset-loader'
import { useAppStore } from '@/stores/app'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useViewStore } from '@/stores/view'
import ZoneDrawingMap from '../ZoneDrawingMap.vue'

const WORLD: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

async function mountMap(slots = {}) {
  i18n.global.locale.value = 'en'
  vi.spyOn(useGeoDataStore(), 'worldCountries').mockResolvedValue(ok(WORLD))
  const wrapper = mount(ZoneDrawingMap, { slots, global: { plugins: [i18n] }, attachTo: document.body })
  await flushPromises()
  // The viewBox of the map is the screen: 960 by 480 pixels
  wrapper.find('svg').element.getScreenCTM = () => new DOMMatrix()
  return wrapper
}

function pointer(type: string, x: number, y: number) {
  return new PointerEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true })
}

function drag(wrapper: Awaited<ReturnType<typeof mountMap>>, from: readonly [number, number], to: readonly [number, number]) {
  const svg = wrapper.find('svg').element
  svg.dispatchEvent(pointer('pointerdown', ...from))
  svg.dispatchEvent(pointer('pointermove', ...to))
  svg.dispatchEvent(pointer('pointerup', ...to))
}

// The application shows its loading for a minimum time before it is ready
async function openAtlas() {
  await useCompositionStore().initializeAtlas()
  await vi.waitFor(() => expect(useAppStore().showSkeleton).toBe(false))
}

// A pixel of the plate carrée of 960 by 480 pixels, at a longitude and a latitude
const pixel = (lon: number, lat: number) => [480 + lon * 960 / 360, 240 - lat * 480 / 180] as const

describe('zoneDrawingMap', () => {
  beforeEach(async () => {
    await startApplication('france' as AtlasId)
    useAppStore().setReady()
    document.body.innerHTML = ''
  })

  afterEach(() => vi.restoreAllMocks())

  it('emits the normalized box of a drag, from any corner', async () => {
    await openAtlas()
    const wrapper = await mountMap()
    drag(wrapper, pixel(16, 43.5), pixel(5, 48.5))

    expect(wrapper.emitted('draw')).toEqual([[[[5, 43.5], [16, 48.5]]]])
  })

  it('emits nothing for a drag of less than 0.2 degree', async () => {
    await openAtlas()
    const wrapper = await mountMap()
    drag(wrapper, pixel(5, 43.5), pixel(5.1, 48.5))

    expect(wrapper.emitted('draw')).toBeUndefined()
  })

  it('draws two rectangles for an entry whose box crosses the antimeridian', async () => {
    const code = 'FJ' as TerritoryCode
    useCompositionEntriesStore().setEntries([{ code, name: 'Fiji', bounds: [[177, -21], [-178, -12]] }])
    useViewStore().setActiveTerritories([code])
    const wrapper = await mountMap()

    expect(wrapper.findAll('[data-entry-rect]')).toHaveLength(2)
  })

  it('names each rectangle in its title', async () => {
    const codes = ['ZZ-1', 'ZZ-2'] as TerritoryCode[]
    useCompositionEntriesStore().setEntries(codes.map((code, index) => ({ code, name: `Zone ${index + 1}`, bounds: [[0, 0], [10, 10]] })))
    useViewStore().setActiveTerritories(codes)
    const wrapper = await mountMap()

    expect(wrapper.findAll('[data-entry-rect] title').map(title => title.text())).toEqual(['Zone 1', 'Zone 2'])
  })

  it.each([
    { controls: 'the tools', selector: '.tabs' },
    { controls: 'the controls of the corner', selector: ':has(> [data-corner])' },
  ])('writes the name of a rectangle below it when $controls cover the place above it', async ({ selector }) => {
    const code = 'ZZ-1' as TerritoryCode
    // A rectangle from the pixel (100, 70) to the pixel (160, 130), under the controls that cover the top left of the map
    useCompositionEntriesStore().setEntries([{ code, name: 'Zone 1', bounds: [[-142.5, 41.25], [-120, 63.75]] }])
    useViewStore().setActiveTerritories([code])
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this instanceof SVGSVGElement) {
        return new DOMRect(0, 0, 960, 480)
      }
      return this.matches(selector) ? new DOMRect(0, 0, 300, 60) : new DOMRect()
    })
    const wrapper = await mountMap({ corner: '<span data-corner />' })
    // The map appears once the world is read: a resize of the window measures its elements, as a ResizeObserver does in a browser
    window.dispatchEvent(new Event('resize'))
    await flushPromises()

    expect(Number(wrapper.find('[data-entry-rect] text').attributes('y'))).toBeGreaterThan(130)
  })

  it('draws the box traced for the main map', async () => {
    const code = 'ZZ-1' as TerritoryCode
    useCompositionEntriesStore().setEntries([{ code, name: 'Zone 1', bounds: [[-180, -90], [180, 90]], traced: [[0, 0], [36, 18]] }])
    useViewStore().setActiveTerritories([code])
    const wrapper = await mountMap()

    expect(Number(wrapper.find('[data-entry-rect] rect').attributes('width'))).toBeCloseTo(96)
  })

  it('moves the view with the arrows', async () => {
    const wrapper = await mountMap()
    const group = () => wrapper.find('svg > g').attributes('transform')
    await wrapper.find('svg').trigger('keydown', { key: '+' })
    const zoomed = group()
    await wrapper.find('svg').trigger('keydown', { key: 'ArrowRight' })

    expect(zoomed).not.toBe('translate(0,0) scale(1)')
    expect(group()).not.toBe(zoomed)
  })

  it('emits nothing while an atlas loads', async () => {
    await openAtlas()
    useAppStore().startLoadingAtlas()
    const wrapper = await mountMap()
    drag(wrapper, pixel(16, 43.5), pixel(5, 48.5))

    expect(wrapper.emitted('draw')).toBeUndefined()
  })

  it('shows a failed read of the world, and reads it again on retry', async () => {
    i18n.global.locale.value = 'en'
    const read = vi.spyOn(useGeoDataStore(), 'worldCountries')
      .mockResolvedValueOnce(err({ code: 'JSON_FILE_UNREACHABLE', path: '/data/world.json' }))
      .mockResolvedValueOnce(ok(WORLD))
    const wrapper = mount(ZoneDrawingMap, { global: { plugins: [i18n] }, attachTo: document.body })
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)

    await wrapper.find('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(read).toHaveBeenCalledTimes(2)
    expect(wrapper.find('svg[role="application"]').exists()).toBe(true)
  })

  it('emits nothing while an atlas initializes', async () => {
    await openAtlas()
    const wrapper = await mountMap()
    useCompositionStore().isInitializing = true
    drag(wrapper, pixel(16, 43.5), pixel(5, 48.5))

    expect(wrapper.emitted('draw')).toBeUndefined()
  })

  it('emits nothing after a failed opening', async () => {
    vi.spyOn(PresetLoader, 'loadPreset').mockResolvedValueOnce(err({ code: 'PRESET_UNKNOWN', presetId: 'none' }))
    await openAtlas()
    const wrapper = await mountMap()
    drag(wrapper, pixel(16, 43.5), pixel(5, 48.5))

    expect(wrapper.emitted('draw')).toBeUndefined()
  })

  it('disables zoom out and reset at the default view and enables them once zoomed', async () => {
    const wrapper = await mountMap()
    const zoomGroup = wrapper.get('[role="group"][aria-label="Zoom controls"]')
    const [zoomIn, zoomOut, reset] = zoomGroup.findAll('button')

    expect(zoomIn!.attributes('disabled')).toBeUndefined()
    expect(zoomOut!.attributes('disabled')).toBeDefined()
    expect(reset!.attributes('disabled')).toBeDefined()

    await zoomIn!.trigger('click')
    expect(zoomOut!.attributes('disabled')).toBeUndefined()
    expect(reset!.attributes('disabled')).toBeUndefined()

    await reset!.trigger('click')
    expect(zoomOut!.attributes('disabled')).toBeDefined()
    expect(reset!.attributes('disabled')).toBeDefined()
  })

  it('cancels an active draft when Escape is pressed', async () => {
    await openAtlas()
    const wrapper = await mountMap()
    const svg = wrapper.find('svg').element

    svg.dispatchEvent(pointer('pointerdown', ...pixel(5, 43.5)))
    svg.dispatchEvent(pointer('pointermove', ...pixel(16, 48.5)))
    await wrapper.vm.$nextTick()
    expect(wrapper.find('rect[stroke-dasharray]').exists()).toBe(true)

    await wrapper.find('svg').trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('rect[stroke-dasharray]').exists()).toBe(false)

    svg.dispatchEvent(pointer('pointerup', ...pixel(16, 48.5)))
    expect(wrapper.emitted('draw')).toBeUndefined()
  })
})
