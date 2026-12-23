import type { PageView } from '../audience'
import type { AtlasId, PresetId } from '@/types/branded'
import { describe, expect, it } from 'vitest'
import { actionEvent, pageViewEvent } from '../audience'
import { UMAMI_ORIGIN } from '../endpoints'

const VISIT = { website: 'site', hostname: 'shallowred.github.io', language: 'fr-FR' }
const SHARED_LINK = { atlas: 'france', preset: 'france-inhabited-equal', t: '{"s_FR-GP":1.5}', proposal: 'FR-GP', canvas: '800x600' }

function payloadOf(page: Partial<PageView> = {}) {
  return pageViewEvent({ path: '/', title: 'map', query: {}, referrer: '', origin: 'https://shallowred.github.io', ...page }, VISIT).payload
}

describe('pageViewEvent', () => {
  it('sends the declared fields only', () => {
    expect(payloadOf()).toEqual({ ...VISIT, url: '/', title: 'map', referrer: '' })
  })

  it('keeps the labels of the link and leaves the shared composition out', () => {
    expect(payloadOf({ query: { ...SHARED_LINK, utm_source: 'notebook-france', utm_campaign: 'jour-de-la-carte', utm_term: 'x' } }).url)
      .toBe('/?utm_source=notebook-france&utm_campaign=jour-de-la-carte')
    expect(payloadOf({ query: SHARED_LINK }).url).toBe('/')
  })

  it.each([['a person@example.org'], [''], ['x'.repeat(51)], [['a', 'b']], [null]])('leaves out the label %j', (utm_source) => {
    expect(payloadOf({ query: { utm_source } }).url).toBe('/')
  })

  it.each([
    ['https://observablehq.com/@shallowred/atlas?x=1', 'https://observablehq.com'],
    ['https://shallowred.github.io/other/', ''],
    ['android-app://com.example/', ''],
    ['', ''],
  ])('gives the origin of the external referrer %s', (referrer, expected) => {
    expect(payloadOf({ referrer }).referrer).toBe(expected)
  })
})

describe('actionEvent', () => {
  it('sends the page without label nor referrer, the map and the values of the action', () => {
    expect(actionEvent({ name: 'map-exported', format: 'svg', method: 'download' }, { atlasId: 'france' as AtlasId, presetId: 'france-departments-equal' as PresetId }, '/', VISIT)).toEqual({
      type: 'event',
      payload: { ...VISIT, url: '/', name: 'map-exported', data: { atlas: 'france', preset: 'france-departments-equal', format: 'svg', method: 'download' } },
    })
  })

  it('names the map without preset', () => {
    expect(actionEvent({ name: 'atlas-opened', via: 'choice' }, { atlasId: 'world' as AtlasId, presetId: null }, '/', VISIT).payload.data).toEqual({ atlas: 'world', preset: 'none', via: 'choice' })
  })
})

it('keeps the origin that the notebooks copy', () => {
  expect(UMAMI_ORIGIN, 'Change helpers/audience.js of ShallowRed/atlas-composer-notebooks too: it holds a copy of this origin').toBe('https://stats.vignettes.io')
})
