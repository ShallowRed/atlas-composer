import type { AtlasExplanations } from '#types'
import { describe, expect, it } from 'vitest'
import { listExplanationErrors } from '#scripts/utils/explanations'

const explanation: AtlasExplanations['explanations'][number] = {
  territories: ['FR-YT'],
  text: { en: 'Claimed by the Comoros.', fr: 'Revendiquée par les Comores.' },
  sources: [{ title: 'Title', publisher: 'Publisher', url: 'https://example.org/', readOn: '2026-12-26' }],
}

const errorsOf = (changes: object) => listExplanationErrors({ explanations: [{ ...explanation, ...changes }] }, ['FR-YT'])

describe('listExplanationErrors', () => {
  it('accepts a sourced statement on a territory of the atlas, or on a place without a territory', async () => {
    expect(await errorsOf({})).toEqual([])
    expect(await errorsOf({ territories: undefined, place: { en: 'Clipperton', fr: 'Clipperton' } })).toEqual([])
  })

  it.each([
    ['without a source', { sources: [] }],
    ['with a source read on no day', { sources: [{ title: 'Title', publisher: 'Publisher', url: 'https://example.org/' }] }],
    ['with a source read on a day that does not exist', { sources: [{ ...explanation.sources[0], readOn: '2026-02-30' }] }],
    ['on a territory and a place at once', { place: { en: 'Clipperton', fr: 'Clipperton' } }],
    ['with an address that is not https', { sources: [{ ...explanation.sources[0], url: 'http://example.org/' }] }],
    ['longer than 200 characters', { text: { en: 'a'.repeat(201), fr: 'a' } }],
    ['in one language', { text: { en: 'Claimed by the Comoros.' } }],
    ['on no territory and no place', { territories: undefined }],
    ['on a territory of another atlas', { territories: ['JP-SEN'] }],
  ])('refuses a statement %s', async (_case, changes) => {
    expect(await errorsOf(changes)).not.toEqual([])
  })
})
