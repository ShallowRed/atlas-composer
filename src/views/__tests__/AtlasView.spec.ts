import type { AtlasId } from '@/types/branded'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { readAtlasContours, readCompositeSources, stubAtlasPreviewFetch } from '@/__tests__/test-utils'
import { err } from '@/core/types/result'
import i18n from '@/i18n'
import siteRouter from '@/router'
import { measureTerritories } from '@/services/rendering/territory-measures'
import { useExamplesStore } from '@/stores/examples'
import AtlasView from '@/views/AtlasView.vue'

async function mountAtlasPage(path: string, shouldFail?: (url: string) => boolean, pinia = createPinia()) {
  stubAtlasPreviewFetch(shouldFail)
  const router = createRouter({ history: createMemoryHistory(), routes: siteRouter.options.routes })
  await router.push(path)
  const { atlasId } = router.currentRoute.value.matched[0]!.props.default as { atlasId: AtlasId }
  const wrapper = mount(AtlasView, { props: { atlasId }, global: { plugins: [pinia, i18n, router] } })
  await flushPromises()
  await vi.waitFor(() => expect(wrapper.find('svg').exists()).toBe(true))
  return wrapper
}

type AtlasPage = Awaited<ReturnType<typeof mountAtlasPage>>

const factsOf = (wrapper: AtlasPage) => wrapper.get('[aria-live]').text()
function chooseInList(wrapper: AtlasPage, name: string) {
  return wrapper.findAll('section li button').find(button => button.text().startsWith(name))!.trigger('click')
}

describe('atlasView', () => {
  beforeEach(() => {
    // jsdom has no layout
    Element.prototype.scrollIntoView = vi.fn()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the map, the notes and the origin of the preset in the address', async () => {
    const wrapper = await mountAtlasPage('/atlas/europe?preset=europe-adjusted-east')

    expect(wrapper.get('h1').text()).toBe('Europe')
    expect(wrapper.get('[aria-current]').text()).toBe('Adjusted scales, insets to the east')
    expect(wrapper.get('a.btn-primary').attributes('href')).toBe('/?atlas=europe&preset=europe-adjusted-east')
    expect(wrapper.findAll('figcaption li').map(note => note.text())).toContainEqual(expect.stringMatching(/^Kosovo: this designation is without prejudice/))
    const origin = wrapper.findAll('section').at(-1)!
    expect(origin.get('a').attributes('href')).toBe('https://github.com/rveciana/d3-composite-projections/blob/master/src/conicConformalEurope.js')
    expect(origin.text()).toContain('@atlas-composer/preset-library/europe/europe-adjusted-east')
  })

  it('shows the claims that the notes of a map of Japan state', async () => {
    const wrapper = await mountAtlasPage('/atlas/japan?preset=japan-claimed-adjusted')

    expect(wrapper.get('figcaption').text()).toContain('Japan administers the Senkaku islands, which China and Taiwan claim')
    expect(wrapper.find('.claimed').exists()).toBe(true)

    await chooseInList(wrapper, 'Southern Kurils')
    expect(wrapper.find('.gathered.is-selected').exists()).toBe(true)
    expect(wrapper.find('.frame-selected').exists()).toBe(false)
  })

  it('shows the measures of the territory chosen in the list or on the map, at first of one with another scale', async () => {
    const wrapper = await mountAtlasPage('/atlas/france?preset=france-inhabited-adjusted')

    expect(factsOf(wrapper)).toMatch(/^Saint MartinArea.*Scale×5\.3.*ReferenceMetropolitan France$/)
    expect(wrapper.findAll('svg title').map(title => title.text())).toContain('New Caledonia · ×0.32')

    await chooseInList(wrapper, 'Metropolitan France')
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledOnce()
    expect(factsOf(wrapper)).toMatch(/Scale×1Reference/)
    expect(wrapper.find('.true-outline').exists()).toBe(false)

    await chooseInList(wrapper, 'French Southern')
    expect(factsOf(wrapper)).toContain('not on the map')

    await wrapper.findAll('svg [role=button]').find(frame => frame.text().includes('Mayotte'))!.trigger('click')
    expect(factsOf(wrapper)).toMatch(/^Mayotte/)
    expect(wrapper.findAll('section li [aria-current]').map(button => button.text())).toContain('Mayotte')
  })

  it('draws the outline at the scale of the reference', async () => {
    const wrapper = await mountAtlasPage('/atlas/usa')
    const { territories, referenceCode } = measureTerritories(
      readCompositeSources().find(({ presetId }) => presetId === 'usa-adjusted')!.config,
      readAtlasContours('usa'),
    )
    const reference = territories.find(({ code }) => code === referenceCode)!

    expect(factsOf(wrapper)).toMatch(/^Alaska/)
    expect(Number(wrapper.get('.true-outline').attributes('transform')!.match(/scale\((.+)\)/)![1])).toBeCloseTo(reference.frames[0]!.pixelsPerKm, 6)
  })

  it('chooses a territory that shares its frame by its own outline, and opens the zone that lists it', async () => {
    const wrapper = await mountAtlasPage('/atlas/europe')
    const zone = wrapper.get('details')
    const compared = () => wrapper.findAll('tbody th').map(name => name.text())

    expect(zone.get('summary').text()).toBe('Europe, 38 territories')
    expect(zone.findAll('li')).toHaveLength(38)
    expect(zone.attributes('open')).toBeUndefined()
    expect(compared()).not.toContain('Germany')

    await wrapper.findAll('.gathered').find(path => path.text() === 'Germany')!.trigger('click')
    expect(factsOf(wrapper)).toMatch(/^Germany/)
    expect(wrapper.get('.gathered.is-selected').text()).toBe('Germany')
    expect(zone.attributes('open')).toBeDefined()
    expect(zone.get('[aria-current]').text()).toBe('Germany')
    expect(compared()).toContain('Germany')
    expect(compared()).not.toContain('Italy')
  })

  it('lists and compares the territories of a zone that insets enlarge, each chosen by its inset or by its outline', async () => {
    const wrapper = await mountAtlasPage('/atlas/pacific')
    const row = (name: string) => wrapper.findAll('tbody tr').find(({ element }) => element.textContent!.trim().startsWith(name))!

    expect(wrapper.find('details').exists()).toBe(false)
    expect(wrapper.findAll('h3').map(title => title.text())).toContain('States in free association')
    const names = wrapper.findAll('tbody th').map(name => name.text())
    expect(names).toEqual(expect.arrayContaining(['Vanuatu', 'Guam', 'French Polynesia']))
    expect(new Set(names).size).toBe(names.length)
    expect(wrapper.findAll('section li button').map(button => button.text()).find(text => text.startsWith('×'))).toBe('×14.3 and ×1Palau')
    expect(row('Guam').text()).toMatch(/north.*above/s)

    // The outline is the one of the islands that the inset enlarges
    const { territories } = measureTerritories(readCompositeSources().find(({ presetId }) => presetId === 'pacific-adjusted')!.config, readAtlasContours('pacific'))
    await chooseInList(wrapper, 'French Polynesia')
    expect(wrapper.get('.true-outline').attributes('d')!.match(/M/g)).toHaveLength(territories.find(({ code }) => code === 'FR-PF')!.frames[0]!.part!.length)

    await wrapper.findAll('svg [role=button]').find(frame => frame.text().includes('Guam'))!.trigger('click')
    expect(factsOf(wrapper)).toMatch(/^Guam.*Scale×14\.3 and ×1/)
    expect(wrapper.get('.gathered.is-selected').text()).toBe('Guam')
    expect(wrapper.findAll('.frame-selected')).toHaveLength(1)

    await wrapper.findAll('.gathered').find(path => path.text() === 'Vanuatu')!.trigger('click')
    expect(factsOf(wrapper)).toMatch(/^Vanuatu.*Scale×1Distance/)
    expect(wrapper.find('.frame-selected').exists()).toBe(false)
  })

  it('compares the territories with the chosen reference, which gives way on a map that leaves it out', async () => {
    const wrapper = await mountAtlasPage('/atlas/france?preset=france-inhabited-adjusted')
    const reference = wrapper.get('select')
    const row = (name: string) => wrapper.findAll('tbody tr').find(({ element }) => element.textContent!.trim().startsWith(name))
    const optionOf = (name: string) => wrapper.findAll('option').find(option => option.text() === name)

    expect(wrapper.text()).toContain('Wallis and Futuna and Saint Barthélemy: the first territory is 5.3 times the size of the second. On this map, the second looks 6.1 times larger.')
    const comparedGuiana = wrapper.findAll('section li button').find(button => button.text() === '×0.6French Guiana')!
    expect(comparedGuiana.get('.drawn').attributes('transform')).toMatch(/^scale\(0\.6/)
    expect(optionOf('French Southern and Antarctic Lands')).toBeUndefined()
    expect(row('Metropolitan France')).toBeUndefined()
    expect(wrapper.get('tbody th').text()).toBe('Saint Pierre and Miquelon')
    expect(wrapper.findAll('tbody th').at(-1)!.text()).toBe('New Caledonia')
    expect(row('Mayotte')!.text()).toMatch(/7,800 km.*southeast.*right/s)

    await reference.setValue(optionOf('Réunion')!.attributes('value'))
    expect(factsOf(wrapper)).toMatch(/Scale×4\.1.*ReferenceRéunion$/)
    expect(row('Réunion')).toBeUndefined()
    expect(row('Mayotte')!.text()).toMatch(/1,400 km.*northwest/s)

    const [real, drawn] = row('Mayotte')!.findAll('i').map(arrow => Number(arrow.attributes('style')!.match(/rotate\((.+)deg\)/)![1]))
    expect(real).toBeCloseTo(-51.8, 0)
    expect(drawn).toBeDefined()

    await row('Mayotte')!.trigger('click')
    expect(factsOf(wrapper)).toMatch(/^Mayotte/)
  })

  it('keeps the table when the map of the world does not load, and tries again', async () => {
    vi.stubGlobal('IntersectionObserver', vi.fn(function (this: IntersectionObserver, callback: IntersectionObserverCallback) {
      this.observe = () => callback([{ isIntersecting: true } as IntersectionObserverEntry], this)
      this.disconnect = () => {}
    }))
    const wrapper = await mountAtlasPage('/atlas/portugal', url => url.includes('world-territories'))
    await vi.waitFor(() => expect(wrapper.find('[role=alert]').exists()).toBe(true))

    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
    const calls = vi.mocked(fetch).mock.calls.length
    await wrapper.findAll('button').find(button => button.text() === 'Try again')!.trigger('click')
    expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(calls)
  })

  it('shows the sourced statements of an atlas that has some', async () => {
    const statuses = (wrapper: AtlasPage) => wrapper.findAll('section').find(section => section.find('h2').exists() && section.get('h2').text() === 'Status')
    const france = await mountAtlasPage('/atlas/france')
    await vi.waitFor(() => expect(statuses(france)).toBeDefined())

    const mayotte = statuses(france)!.findAll('dl > div').find(({ element }) => element.querySelector('dt')!.textContent!.trim() === 'Mayotte')!
    expect(mayotte.text()).toMatch(/claimed by the Comoros.*read on Dec 26, 2026/s)
    expect(mayotte.findAll('a').map(link => link.attributes('href'))).toContain('https://hrlibrary.umn.edu/resolutions/49/18GA1994.html')
    const names = statuses(france)!.findAll('dt').map(name => name.text())
    expect(names).toContain('New Caledonia and French Polynesia')
    expect(names.filter(name => name === 'French Southern and Antarctic Lands')).toHaveLength(1)
    expect(statuses(france)!.text()).toMatch(/Tromelin is claimed by Mauritius.*Adélie Land/s)

    expect(statuses(await mountAtlasPage('/atlas/portugal'))).toBeUndefined()
  })

  it('says that the statements did not load', async () => {
    const pinia = createPinia()
    useExamplesStore(pinia).loadExplanations = async () => err({ code: 'JSON_FILE_UNREACHABLE', path: 'france.json' })
    const wrapper = await mountAtlasPage('/atlas/france', undefined, pinia)

    expect(wrapper.get('[role=alert]').text()).toContain('france.json')
  })

  it('opens a preset by its former identifier, and the default preset for one of another atlas or an unknown one', async () => {
    const shown = async (preset: string) => (await mountAtlasPage(`/atlas/france?preset=${preset}`)).get('[aria-current]').text()

    expect(await shown('france-standard')).toBe('101 departments, one scale')
    expect(await shown('japan-adjusted')).toBe('Inhabited territories, adjusted scales')
    expect(await shown('atlantis')).toBe('Inhabited territories, adjusted scales')
  })
})
