import type { AtlasId } from '@/types/branded'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { readAtlasContours, readCompositeSources, stubAtlasPreviewFetch } from '@/__tests__/test-utils'
import i18n from '@/i18n'
import siteRouter from '@/router'
import { measureTerritories } from '@/services/rendering/territory-measures'
import AtlasView from '@/views/AtlasView.vue'

async function mountAtlasPage(path: string) {
  stubAtlasPreviewFetch()
  const router = createRouter({ history: createMemoryHistory(), routes: siteRouter.options.routes })
  await router.push(path)
  const { atlasId } = router.currentRoute.value.matched[0]!.props.default as { atlasId: AtlasId }
  const wrapper = mount(AtlasView, { props: { atlasId }, global: { plugins: [createPinia(), i18n, router] } })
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

    expect(zone.get('summary').text()).toBe('Europe, 38 territories')
    expect(zone.findAll('li')).toHaveLength(38)
    expect(zone.attributes('open')).toBeUndefined()

    await wrapper.findAll('.gathered').find(path => path.text() === 'Germany')!.trigger('click')
    expect(factsOf(wrapper)).toMatch(/^Germany/)
    expect(wrapper.get('.gathered.is-selected').text()).toBe('Germany')
    expect(zone.attributes('open')).toBeDefined()
    expect(zone.get('[aria-current]').text()).toBe('Germany')
  })

  it('opens a preset by its former identifier, and the default preset for one of another atlas or an unknown one', async () => {
    const shown = async (preset: string) => (await mountAtlasPage(`/atlas/france?preset=${preset}`)).get('[aria-current]').text()

    expect(await shown('france-standard')).toBe('101 departments, one scale')
    expect(await shown('japan-adjusted')).toBe('Inhabited territories, adjusted scales')
    expect(await shown('atlantis')).toBe('Inhabited territories, adjusted scales')
  })
})
