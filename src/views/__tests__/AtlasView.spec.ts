import type { AtlasId } from '@/types/branded'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { stubAtlasPreviewFetch, WORLD_TOPOLOGY_FILE } from '@/__tests__/test-utils'
import DropdownControl from '@/components/ui/forms/DropdownControl.vue'
import { err } from '@/core/types/result'
import i18n from '@/i18n'
import siteRouter from '@/router'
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

const layoutOf = (wrapper: AtlasPage) => wrapper.get('header button[aria-haspopup=listbox]').text()
const chooseView = (wrapper: AtlasPage, name: string) => wrapper.findAll('fieldset label').find(label => label.text() === name)!.get('input').setValue()
const targetOf = (wrapper: AtlasPage, name: string) => wrapper.findAll('.target').find(target => target.attributes('aria-label')!.startsWith(name))!
const choose = (wrapper: AtlasPage, name: string) => targetOf(wrapper, name).trigger('keydown', { key: 'Enter' })
const cardOf = (wrapper: AtlasPage) => wrapper.get('[role=status]').text()

describe('atlasView', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener: () => {}, removeEventListener: () => {} }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the map, the notes and the origin of the preset in the address', async () => {
    const wrapper = await mountAtlasPage('/atlas/europe?preset=europe-adjusted-east')

    expect(wrapper.get('h1').text()).toBe('Europe')
    expect(layoutOf(wrapper)).toContain('Adjusted scales, insets to the east')
    expect(wrapper.get('a.btn-primary').attributes('href')).toBe('/?atlas=europe&preset=europe-adjusted-east')
    expect(wrapper.findAll('section li').map(note => note.text())).toContainEqual(expect.stringMatching(/^Kosovo: this designation is without prejudice/))
    const origin = wrapper.findAll('section').at(-1)!
    expect(origin.get('a').attributes('href')).toBe('https://github.com/rveciana/d3-composite-projections/blob/master/src/conicConformalEurope.js')
    expect(origin.text()).toContain('@atlas-composer/preset-library/europe/europe-adjusted-east')
  })

  it('removes the map of an atlas as soon as the page of another one opens', async () => {
    const wrapper = await mountAtlasPage('/atlas/france')
    let finish = () => {}
    const load = useExamplesStore().loadPresetPreview
    vi.spyOn(useExamplesStore(), 'loadPresetPreview').mockImplementation(async (id) => {
      await new Promise<void>(resolve => finish = resolve)
      return load(id)
    })

    await wrapper.setProps({ atlasId: 'japan' as AtlasId })
    expect(wrapper.get('h1').text()).toBe('Japan')
    expect(wrapper.find('.land').exists()).toBe(false)
    expect(wrapper.findAll('fieldset input')).toHaveLength(3)
    await vi.waitFor(() => expect(wrapper.get('.skeleton').isVisible()).toBe(true))

    finish()
    await vi.waitFor(() => expect(wrapper.find('.land[data-code^=JP]').exists()).toBe(true))
    await vi.waitFor(() => expect(wrapper.find('.skeleton').exists()).toBe(false))
  })

  it('names the territories without any figure, and keeps the chosen one from a view to the next one', async () => {
    const wrapper = await mountAtlasPage('/atlas/france?preset=france-inhabited-adjusted')
    await choose(wrapper, 'Mayotte')
    expect(wrapper.findAll('.chosen-frame')).toHaveLength(1)
    expect(wrapper.find('[role=status]').exists()).toBe(false)

    for (const view of ['On this map', 'At the same scale', 'At their true places']) {
      await chooseView(wrapper, view)
      expect(new Set(wrapper.findAll('.land.is-selected').map(land => land.attributes('data-code')))).toEqual(new Set(['FR-YT']))
      expect(wrapper.findAll('.target').map(target => target.text()).join(' ')).not.toMatch(/\d/)
    }
    expect(wrapper.find('.frame').exists()).toBe(false)
    expect(targetOf(wrapper, 'French Southern').attributes('aria-label')).toMatch(/, missing$/)

    await choose(wrapper, 'Mayotte')
    expect(wrapper.find('.land.is-selected').exists()).toBe(false)
  })

  it('shows the territory that has the keyboard focus, and keeps it on Enter alone', async () => {
    const wrapper = await mountAtlasPage('/atlas/france?preset=france-inhabited-adjusted')
    const mayotte = targetOf(wrapper, 'Mayotte')
    vi.spyOn(mayotte.element, 'matches').mockReturnValue(true)
    await mayotte.trigger('focus')
    expect(wrapper.find('.land.is-selected').attributes('data-code')).toBe('FR-YT')
    expect(mayotte.attributes('aria-pressed')).toBe('false')

    await choose(wrapper, 'Mayotte')
    expect(wrapper.find('.land.is-selected').attributes('data-code')).toBe('FR-YT')
    expect(mayotte.attributes('aria-pressed')).toBe('true')

    await mayotte.trigger('blur')
    const reunion = targetOf(wrapper, 'Réunion')
    vi.spyOn(reunion.element, 'matches').mockReturnValue(true)
    await reunion.trigger('focus')
    expect(wrapper.find('.land.is-selected').attributes('data-code')).toBe('FR-RE')
    await reunion.trigger('blur')
    expect(wrapper.find('.land.is-selected').exists()).toBe(false)
  })

  it('chooses a territory that shares its frame by its own outline', async () => {
    const wrapper = await mountAtlasPage('/atlas/europe')
    await wrapper.get('.land[data-code=DE]').trigger('click')

    expect(cardOf(wrapper)).toMatch(/^Germany/)
    expect(wrapper.find('.chosen-frame').exists()).toBe(false)
  })

  it('shows the claims that the notes of a map of Japan state', async () => {
    const wrapper = await mountAtlasPage('/atlas/japan?preset=japan-claimed-adjusted')

    expect(wrapper.text()).toContain('Japan administers the Senkaku islands, which China and Taiwan claim')
    expect(wrapper.find('.claimed').exists()).toBe(true)
  })

  it('shows the countries of the world, which load again after a failure', async () => {
    let failWorld = true
    const wrapper = await mountAtlasPage('/atlas/portugal', url => failWorld && url.endsWith(WORLD_TOPOLOGY_FILE))
    await chooseView(wrapper, 'At their true places')
    await vi.waitFor(() => expect(wrapper.find('[role=alert]').exists()).toBe(true))
    expect(wrapper.get('.world').attributes('d')).toBe('')

    failWorld = false
    await wrapper.findAll('button').find(button => button.text() === 'Try again')!.trigger('click')
    await vi.waitFor(() => expect(wrapper.get('.world').attributes('d')).toMatch(/^M/))
    expect(wrapper.find('[role=alert]').exists()).toBe(false)
  })

  it('lists the sourced statements under the name of their territories or of their place', async () => {
    const wrapper = await mountAtlasPage('/atlas/france')
    await vi.waitFor(() => expect(wrapper.text()).toContain('Clipperton'))
    const statementsOn = (name: string) => wrapper.findAll('section div').filter(item => item.element.firstElementChild?.textContent?.trim() === name)

    expect(statementsOn('Mayotte')[0]!.text()).toMatch(/claimed by the Comoros.*read on Dec 26, 2026/s)
    expect(statementsOn('Mayotte')[0]!.findAll('a').map(link => link.attributes('href'))).toContain('https://hrlibrary.umn.edu/resolutions/49/18GA1994.html')
    expect(statementsOn('French Southern and Antarctic Lands')).toHaveLength(2)
  })

  it('says that the statements did not load', async () => {
    const pinia = createPinia()
    useExamplesStore(pinia).loadExplanations = async () => err({ code: 'JSON_FILE_UNREACHABLE', path: 'france.json' })
    const wrapper = await mountAtlasPage('/atlas/france', undefined, pinia)

    expect(wrapper.get('[role=alert]').text()).toContain('france.json')
  })

  it('opens a preset by its former identifier, and the default preset for one of another atlas or an unknown one', async () => {
    const shown = async (preset: string) => layoutOf(await mountAtlasPage(`/atlas/france?preset=${preset}`))

    expect(await shown('france-standard')).toContain('Departments, one scale')
    expect(await shown('japan-adjusted')).toContain('Inhabited territories, adjusted scales')
    expect(await shown('atlantis')).toContain('Inhabited territories, adjusted scales')
  })

  it('opens in the editor the layout that the reader chooses', async () => {
    const wrapper = await mountAtlasPage('/atlas/france')
    expect(wrapper.get('a.btn-primary').attributes('href')).toBe('/?atlas=france')

    wrapper.getComponent(DropdownControl).vm.$emit('change', 'france-inhabited-equal')
    await flushPromises()
    expect(layoutOf(wrapper)).toContain('Inhabited territories, one scale')
    expect(wrapper.get('a.btn-primary').attributes('href')).toBe('/?atlas=france&preset=france-inhabited-equal')
  })

  it('lists the atlases in the menu of the title', async () => {
    const wrapper = await mountAtlasPage('/atlas/portugal?preset=portugal-adjusted')

    expect(wrapper.findAll('nav a').map(link => link.attributes('href'))).toEqual(expect.arrayContaining(['/?atlas=world', '/atlas/france', '/atlas/kiribati']))
    expect(wrapper.get('nav [aria-current=page]').text()).toContain('Portugal')
  })
})
