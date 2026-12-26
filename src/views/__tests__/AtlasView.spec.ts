import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { stubAtlasPreviewFetch } from '@/__tests__/test-utils'
import i18n from '@/i18n'
import siteRouter from '@/router'
import AtlasView from '@/views/AtlasView.vue'

async function mountAtlasPage(path: string) {
  stubAtlasPreviewFetch()
  const router = createRouter({ history: createMemoryHistory(), routes: siteRouter.options.routes })
  await router.push(path)
  const { atlasId } = router.currentRoute.value.matched[0]!.props.default as { atlasId: string }
  const wrapper = mount(AtlasView, { props: { atlasId }, global: { plugins: [createPinia(), i18n, router] } })
  await flushPromises()
  await vi.waitFor(() => expect(wrapper.find('svg').exists()).toBe(true))
  return wrapper
}

describe('atlasView', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the map, the notes and the origin of the preset in the address', async () => {
    const wrapper = await mountAtlasPage('/atlas/europe?preset=europe-adjusted-east')

    expect(wrapper.get('h1').text()).toBe('Europe')
    expect(wrapper.get('[aria-current]').text()).toBe('Adjusted scales, insets to the east')
    expect(wrapper.get('a.btn-primary').attributes('href')).toBe('/?atlas=europe&preset=europe-adjusted-east')
    expect(wrapper.findAll('figcaption li').map(note => note.text())).toContainEqual(expect.stringMatching(/^Kosovo: this designation is without prejudice/))
    expect(wrapper.get('dl a').attributes('href')).toBe('https://github.com/rveciana/d3-composite-projections/blob/master/src/conicConformalEurope.js')
    expect(wrapper.get('dl').text()).toContain('@atlas-composer/preset-library/europe/europe-adjusted-east')
  })

  it('shows the claims that the notes of a map of Japan state', async () => {
    const wrapper = await mountAtlasPage('/atlas/japan?preset=japan-claimed-adjusted')

    expect(wrapper.get('figcaption').text()).toContain('Japan administers the Senkaku islands, which China and Taiwan claim')
    expect(wrapper.find('.claimed').exists()).toBe(true)
  })

  it('opens a preset by its former identifier, and the default preset for one of another atlas or an unknown one', async () => {
    const shown = async (preset: string) => (await mountAtlasPage(`/atlas/france?preset=${preset}`)).get('[aria-current]').text()

    expect(await shown('france-standard')).toBe('101 departments, one scale')
    expect(await shown('japan-adjusted')).toBe('Inhabited territories, adjusted scales')
    expect(await shown('atlantis')).toBe('Inhabited territories, adjusted scales')
  })
})
