import { describe, expect, it } from 'vitest'
import { parseSavedComposition } from '../saved-composition'

const DAY = 24 * 60 * 60 * 1000
const DATE = '2026-12-01T10:00:00.000Z'
const NOW = Date.parse(DATE)

function textOf({ metadata, ...file }: { metadata?: object, territories?: unknown, editor?: unknown } = {}): string {
  return JSON.stringify({ metadata: { atlasId: 'europe', exportDate: DATE, ...metadata }, territories: [{ code: 'PT-CONT' }], ...file })
}

describe('parseSavedComposition', () => {
  it('gives the value, the atlas and the date of a readable composition', () => {
    const text = textOf()

    expect(parseSavedComposition(text, NOW)).toEqual({ state: 'readable', value: JSON.parse(text), atlasId: 'europe', date: NOW, tracedZoneCount: 0 })
  })

  it('counts the active and unchecked zones, without the zones of a layout', () => {
    const text = textOf({
      territories: [{ code: 'ZZ-1' }, { code: 'ZZ-2' }, { code: 'FR-MET' }],
      editor: { uncheckedTerritories: [{ code: 'ZZ-3' }, { code: 'ES-CONT' }], layoutZones: ['ZZ-1'] },
    })

    expect(parseSavedComposition(text, NOW)).toMatchObject({ tracedZoneCount: 2 })
  })

  it('expires more than 30 days after the date of the file', () => {
    expect(parseSavedComposition(textOf(), NOW + 30 * DAY).state).toBe('readable')
    expect(parseSavedComposition(textOf(), NOW + 30 * DAY + 1).state).toBe('expired')
  })

  it('judges the age before the atlas', () => {
    expect(parseSavedComposition(textOf({ metadata: { atlasId: 'atlantis' } }), NOW + 31 * DAY)).toEqual({ state: 'expired' })
  })

  it.each([
    ['a text that is not JSON', '{', null, null],
    ['a JSON value that is not an object', 'null', null, null],
    ['an atlas that the registry does not hold', textOf({ metadata: { atlasId: 'atlantis' } }), null, NOW],
    ['a file without date', textOf({ metadata: { exportDate: undefined } }), 'europe', null],
    ['a date that cannot be read', textOf({ metadata: { exportDate: 'yesterday' } }), 'europe', null],
  ])('gives %s as unreadable, with the atlas and the date that can be read', (_title, text, atlasId, date) => {
    expect(parseSavedComposition(text, NOW)).toEqual({ state: 'unreadable', atlasId, date })
  })
})
