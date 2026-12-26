import type { AtlasId, TerritoryCode } from '@/types/branded'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { startApplication } from '@/__tests__/composite-utils'
import { err, ok } from '@/core/types/result'
import i18n from '@/i18n'
import { PresetLoader } from '@/services/presets/preset-loader'
import { useAppStore } from '@/stores/app'
import { useBordersStore } from '@/stores/borders'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useUIStore } from '@/stores/ui'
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

function pointer(type: string, x: number, y: number, button = 0) {
  return new PointerEvent(type, { clientX: x, clientY: y, button, bubbles: true, cancelable: true })
}

function drag(wrapper: Awaited<ReturnType<typeof mountMap>>, from: readonly [number, number], to: readonly [number, number], button = 0) {
  const svg = wrapper.find('svg').element
  svg.dispatchEvent(pointer('pointerdown', ...from, button))
  svg.dispatchEvent(pointer('pointermove', ...to, button))
  svg.dispatchEvent(pointer('pointerup', ...to, button))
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

  it('emits nothing for a drag under 4 px, even when its box is large enough for a zone', async () => {
    await openAtlas()
    const wrapper = await mountMap()

    drag(wrapper, [400, 200], [402, 203])
    expect(wrapper.emitted('draw')).toBeUndefined()

    drag(wrapper, [400, 200], [403, 203])
    expect(wrapper.emitted('draw')).toHaveLength(1)
  })

  it('shows the rectangle and the bounds of a drag from 4 px, the distance that creates a zone', async () => {
    await openAtlas()
    const wrapper = await mountMap()
    const svg = wrapper.find('svg').element
    const isShown = () => ['rect[stroke-dasharray]', '[data-draft-bounds]'].map(selector => wrapper.find(selector).exists())

    svg.dispatchEvent(pointer('pointerdown', 400, 200))
    svg.dispatchEvent(pointer('pointermove', 402, 203))
    await nextTick()
    expect(isShown()).toEqual([false, false])

    svg.dispatchEvent(pointer('pointermove', 403, 203))
    await nextTick()
    expect(isShown()).toEqual([true, true])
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

  it('reads the countries of the rule of the borders, at its mount and after a change, and keeps its map meanwhile', async () => {
    const wrapper = await mountMap()
    const read = vi.mocked(useGeoDataStore().worldCountries)
    expect(read).toHaveBeenLastCalledWith('de-facto')

    useBordersStore().setRule('un-maps')
    await nextTick()
    expect(wrapper.find('svg[role="application"]').exists()).toBe(true)
    await flushPromises()

    expect(read).toHaveBeenLastCalledWith('un-maps')
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('keeps its map when the read of a rule left meanwhile fails', async () => {
    const wrapper = await mountMap()
    let failRead = () => {}
    vi.mocked(useGeoDataStore().worldCountries).mockReturnValueOnce(new Promise((resolve) => {
      failRead = () => resolve(err({ code: 'GEODATA_MISSING_OBJECT', objectName: 'unMaps' }))
    }))

    useBordersStore().setRule('un-maps')
    await nextTick()
    useBordersStore().setRule('de-facto')
    await flushPromises()
    failRead()
    await flushPromises()

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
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

  it('switches temporarily to pan mode while Space is held and restores draw on keyup and blur', async () => {
    await openAtlas()
    const wrapper = await mountMap()
    const svg = wrapper.find('svg')
    await svg.trigger('keydown', { key: '+' })
    const beforePan = wrapper.find('svg > g').attributes('transform')

    expect(svg.classes()).toContain('cursor-crosshair')

    const spaceDown = new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true })
    window.dispatchEvent(spaceDown)
    await wrapper.vm.$nextTick()

    expect(spaceDown.defaultPrevented).toBe(true)
    expect(svg.classes()).toContain('cursor-grab')

    drag(wrapper, [200, 200], [260, 220])
    await wrapper.vm.$nextTick()
    expect(wrapper.find('svg > g').attributes('transform')).not.toBe(beforePan)
    expect(wrapper.emitted('draw')).toBeUndefined()

    window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space', bubbles: true }))
    await wrapper.vm.$nextTick()
    expect(svg.classes()).toContain('cursor-crosshair')

    window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }))
    await wrapper.vm.$nextTick()
    expect(svg.classes()).toContain('cursor-grab')

    window.dispatchEvent(new Event('blur'))
    await wrapper.vm.$nextTick()
    expect(svg.classes()).toContain('cursor-crosshair')
  })

  it.each([
    { name: 'input', create: () => document.createElement('input') },
    { name: 'textarea', create: () => document.createElement('textarea') },
    { name: 'select', create: () => document.createElement('select') },
    {
      name: 'contenteditable',
      create: () => {
        const element = document.createElement('div')
        element.setAttribute('contenteditable', 'true')
        element.tabIndex = 0
        return element
      },
    },
  ])('ignores Space pan when focus is in $name', async ({ create }) => {
    await openAtlas()
    const wrapper = await mountMap()
    const field = create()
    document.body.append(field)
    field.focus()

    const spaceDown = new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true })
    field.dispatchEvent(spaceDown)
    await wrapper.vm.$nextTick()

    expect(spaceDown.defaultPrevented).toBe(false)
    expect(wrapper.find('svg').classes()).toContain('cursor-crosshair')
  })

  it('pans temporarily on middle mouse drag and restores draw on pointerup', async () => {
    await openAtlas()
    const wrapper = await mountMap()
    const svg = wrapper.find('svg')
    await svg.trigger('keydown', { key: '+' })
    const beforePan = wrapper.find('svg > g').attributes('transform')

    const mouseDown = new MouseEvent('mousedown', { button: 1, bubbles: true, cancelable: true })
    svg.element.dispatchEvent(mouseDown)
    expect(mouseDown.defaultPrevented).toBe(true)

    const down = pointer('pointerdown', 200, 200, 1)
    svg.element.dispatchEvent(down)
    await wrapper.vm.$nextTick()
    expect(down.defaultPrevented).toBe(true)
    expect(svg.classes()).toContain('cursor-grabbing')

    svg.element.dispatchEvent(pointer('pointermove', 260, 220, 1))
    await wrapper.vm.$nextTick()
    expect(wrapper.find('svg > g').attributes('transform')).not.toBe(beforePan)

    svg.element.dispatchEvent(pointer('pointerup', 260, 220, 1))
    await wrapper.vm.$nextTick()
    expect(svg.classes()).toContain('cursor-crosshair')
    expect(wrapper.emitted('draw')).toBeUndefined()
  })

  it('gives its shortcuts in the title of the tool that moves the map and in the name of the map', async () => {
    const wrapper = await mountMap()
    const [draw, pan] = wrapper.findAll('[aria-pressed]')

    expect(draw!.attributes('title')).toBeUndefined()
    expect(pan!.attributes('title')).toBe('Move (hold Space)')
    expect(wrapper.get('svg[role="application"]').attributes('aria-label')).toBe('Map of the world to trace a zone on. Arrows: move the map. + and -: zoom.')
  })

  it('shows live formatted bounds while dragging a draft and hides them on click, release or Escape', async () => {
    await openAtlas()
    const wrapper = await mountMap()
    const svg = wrapper.find('svg').element

    svg.dispatchEvent(pointer('pointerdown', ...pixel(-5, 41)))
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-draft-bounds]').exists()).toBe(false)

    svg.dispatchEvent(pointer('pointermove', ...pixel(10, 51)))
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-draft-bounds]').text()).toBe('5° W – 10° E · 41° N – 51° N')

    i18n.global.locale.value = 'fr'
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-draft-bounds]').text()).toBe('5° O – 10° E · 41° N – 51° N')

    await wrapper.find('svg').trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('[data-draft-bounds]').exists()).toBe(false)
  })

  it('shows a temporary status message for a too-small drag but stays silent for a click under 4 px', async () => {
    await openAtlas()
    const wrapper = await mountMap()
    vi.useFakeTimers()

    try {
      const start = pixel(5, 43.5)
      drag(wrapper, start, [start[0] + 2, start[1] + 2])
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[role="status"]').exists()).toBe(false)

      drag(wrapper, pixel(5, 43.5), pixel(5.1, 48.5))
      await wrapper.vm.$nextTick()
      expect(wrapper.get('[role="status"]').text()).toContain('0.2°')

      vi.advanceTimersByTime(2500)
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[role="status"]').exists()).toBe(false)

      drag(wrapper, pixel(5, 43.5), pixel(5.1, 48.5))
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[role="status"]').exists()).toBe(true)

      wrapper.find('svg').element.dispatchEvent(pointer('pointerdown', ...pixel(10, 40)))
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[role="status"]').exists()).toBe(false)
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('syncs hover highlights bidirectionally with uiStore and skips map hover while drawing or panning', async () => {
    await openAtlas()
    const fiji = 'FJ' as TerritoryCode
    const zone = 'ZZ-1' as TerritoryCode
    useCompositionEntriesStore().setEntries([
      { code: fiji, name: 'Fiji', bounds: [[177, -21], [-178, -12]] },
      { code: zone, name: 'Zone 1', bounds: [[5, 43.5], [16, 48.5]] },
    ])
    useViewStore().setActiveTerritories([fiji, zone])
    const uiStore = useUIStore()
    const wrapper = await mountMap()

    uiStore.setHoveredTerritory(fiji)
    await wrapper.vm.$nextTick()
    const fijiGroups = wrapper.findAll('[data-entry-code="FJ"]')
    expect(fijiGroups).toHaveLength(2)
    expect(fijiGroups.every(group => group.attributes('data-hovered') === 'true')).toBe(true)
    expect(fijiGroups.every(group => group.get('rect').classes().includes('stroke-primary'))).toBe(true)
    expect(wrapper.get('[data-entry-code="ZZ-1"]').attributes('data-hovered')).toBeUndefined()

    uiStore.clearHoveredTerritory()
    await wrapper.vm.$nextTick()

    const zoneGroup = wrapper.get('[data-entry-code="ZZ-1"]')
    await zoneGroup.trigger('pointerenter')
    expect(uiStore.hoveredTerritoryCode).toBe(zone)
    expect(zoneGroup.attributes('data-hovered')).toBe('true')

    await zoneGroup.trigger('pointerleave')
    expect(uiStore.hoveredTerritoryCode).toBeNull()

    const svg = wrapper.find('svg').element
    svg.dispatchEvent(pointer('pointerdown', ...pixel(5, 43.5)))
    await wrapper.vm.$nextTick()
    await zoneGroup.trigger('pointerenter')
    expect(uiStore.hoveredTerritoryCode).toBeNull()
    svg.dispatchEvent(pointer('pointerup', ...pixel(5, 43.5)))

    svg.dispatchEvent(pointer('pointerdown', 200, 200, 1))
    await wrapper.vm.$nextTick()
    await zoneGroup.trigger('pointerenter')
    expect(uiStore.hoveredTerritoryCode).toBeNull()
    svg.dispatchEvent(pointer('pointerup', 200, 200, 1))
  })
})
