import type { SharedLink } from '../shared-link'
import type { AtlasId, PresetId } from '@/types/branded'
import { describe, expect, it } from 'vitest'
import { parseSharedLink, serializeSharedLink } from '../shared-link'

describe('parseSharedLink', () => {
  it('reads the atlas and the territories of a link, and ignores the values of the removed views', () => {
    expect(parseSharedLink({
      atlas: 'usa',
      view: 'unified',
      projection: 'mercator',
      territory: 'all-territories',
      rlon: '-40',
      rlat: '10.5',
      rgam: '0',
      p1: '20',
      p2: '50',
      t: JSON.stringify({ 's_FR-GP': 1.5, 'tx_FR-GP': -320, 'ty_FR-GP': -40 }),
    })).toEqual({
      atlas: 'usa',
      territories: new Map([['FR-GP', { scale: 1.5, translation: [-320, -40] }]]),
    })
  })

  it.each([
    ['an unknown atlas', { atlas: 'nowhere' }],
    ['a repeated atlas', { atlas: ['france', 'usa'] }],
    ['a null atlas', { atlas: null }],
    ['the name of an object member as atlas', { atlas: 'constructor' }],
  ])('ignores %s', (_, query) => {
    expect(parseSharedLink(query)).toEqual({ territories: new Map() })
  })

  it.each(['{', '1', 'null', '"text"', '[1]'])('reads no territory from t=%s', (t) => {
    expect(parseSharedLink({ t }).territories).toEqual(new Map())
  })

  it('reads no territory from a repeated t', () => {
    expect(parseSharedLink({ t: ['{}', '{}'] }).territories).toEqual(new Map())
  })

  it('ignores the values of t that are not finite numbers, and a translation without its second axis', () => {
    const { territories } = parseSharedLink({
      t: '{"s_A":"2","s_B":1e999,"s_C":true,"tx_D":1,"ty_E":1}',
    })

    expect(territories).toEqual(new Map())
  })

  it('leaves Object.prototype unchanged by a __proto__ entry', () => {
    const { territories } = parseSharedLink({ t: '{"s___proto__":2,"__proto__":{"polluted":1}}' })

    expect(territories.get('__proto__')).toEqual({ scale: 2 })
    expect(Object.keys(Object.prototype)).toEqual([])
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })
})

describe('composition in a shared link', () => {
  const EARLIER = { preset: 'france-inhabited-equal', t: '{"s_FR-GP":1.5}', proposal: 'FR-MET', proposalVersion: '3' }

  it('comes from the fragment, with the atlas of the query and none of the settings that earlier links hold', () => {
    expect(parseSharedLink({ atlas: 'france', ...EARLIER }, '#composition=eJyrVg')).toEqual({ atlas: 'france', territories: new Map(), packedComposition: 'eJyrVg' })
  })

  it('stays without a known atlas', () => {
    expect(parseSharedLink({}, '#composition=eJyrVg')).toEqual({ territories: new Map(), packedComposition: 'eJyrVg' })
  })

  it.each(['', '#main-content', '#compositions=x'])('is absent from the fragment "%s"', (fragment) => {
    expect(parseSharedLink({ atlas: 'france', ...EARLIER }, fragment)).toEqual(parseSharedLink({ atlas: 'france', ...EARLIER }))
  })
})

describe('serializeSharedLink', () => {
  it('writes a query that parseSharedLink reads back', () => {
    const link: SharedLink = {
      atlas: 'france' as SharedLink['atlas'],
      territories: new Map([['FR-MET', { scale: 1.5, translation: [12, -4] }], ['FR-RE', { scale: 2 }]]),
    }

    expect(parseSharedLink(serializeSharedLink(link))).toEqual(link)
  })
})

describe('proposal in a shared link', () => {
  const PROPOSAL = { proposal: 'JP-MAIN,JP-RYU', proposalVersion: '3', added: 'JP-OGA', arrangement: 'insets-bottom', scaleMode: 'uniform', canvas: '1200x600' }

  it('reads the composed and the added territories, the options and the canvas, and writes them back', () => {
    const link = parseSharedLink(PROPOSAL)

    expect(link.proposal).toEqual({ codes: ['JP-MAIN', 'JP-RYU'], added: ['JP-OGA'], arrangement: 'insets-bottom', scaleMode: 'uniform', canvas: { width: 1200, height: 600 } })
    expect(serializeSharedLink(link)).toEqual(PROPOSAL)
  })

  it('counts once a territory added twice or already composed', () => {
    expect(parseSharedLink({ proposal: 'JP-MAIN', added: 'JP-OGA,JP-MAIN,JP-OGA,JP-RYU' }).proposal?.added).toEqual(['JP-OGA', 'JP-RYU'])
  })

  it('takes the starting arrangement and scale for an unknown value', () => {
    expect(parseSharedLink({ proposal: 'JP-MAIN', arrangement: 'circle', scaleMode: 'huge' }).proposal).toMatchObject({ arrangement: 'insets-right', scaleMode: 'readable' })
  })

  it.each(['0x500', '960x10001', '960', 'wide'])('ignores the canvas %s', (canvas) => {
    expect(parseSharedLink({ proposal: 'JP-MAIN', canvas }).proposal).not.toHaveProperty('canvas')
  })

  it('leaves out the scales and the positions of a proposal that another version placed', () => {
    const t = JSON.stringify({ 's_JP-RYU': 4.12, 'tx_JP-RYU': 390, 'ty_JP-RYU': 152 })

    expect(parseSharedLink({ proposal: 'JP-MAIN,JP-RYU', t }).territories.size).toBe(0)
    expect(parseSharedLink({ proposal: 'JP-MAIN,JP-RYU', proposalVersion: '3', t }).territories.size).toBe(1)
    expect(parseSharedLink({ t }).territories.size).toBe(1)
  })

  it('reads no proposal without a composed territory', () => {
    expect(parseSharedLink({ added: 'JP-OGA', arrangement: 'insets-bottom' }).proposal).toBeUndefined()
  })
})

describe('preset in a shared link', () => {
  it('reads a valid preset matching the given atlas, and resolves the atlas when preset is passed alone', () => {
    expect(parseSharedLink({ atlas: 'france', preset: 'france-inhabited-equal' })).toEqual({
      atlas: 'france',
      preset: 'france-inhabited-equal',
      territories: new Map(),
    })

    expect(parseSharedLink({ preset: 'europe-adjusted-east' })).toEqual({
      atlas: 'europe',
      preset: 'europe-adjusted-east',
      territories: new Map(),
    })
  })

  it.each([
    ['an unknown preset', { atlas: 'france', preset: 'france-nonexistent' }],
    ['a preset from another atlas', { atlas: 'spain', preset: 'france-inhabited-equal' }],
    ['a repeated preset', { atlas: 'france', preset: ['france-departments-equal', 'france-inhabited-equal'] }],
    ['a null preset', { atlas: 'france', preset: null }],
    ['a preset alongside a proposal', { atlas: 'france', preset: 'france-inhabited-equal', proposal: 'FR-MET' }],
  ])('ignores %s', (_, query) => {
    expect(parseSharedLink(query).preset).toBeUndefined()
  })

  it('rejects both atlas and preset when atlas is unknown', () => {
    expect(parseSharedLink({ atlas: 'nowhere', preset: 'france-departments-equal' })).toEqual({ territories: new Map() })
  })

  it('round-trips atlas, preset and territories, and omits preset when a proposal is present', () => {
    const link: SharedLink = {
      atlas: 'france' as AtlasId,
      preset: 'france-inhabited-equal' as PresetId,
      territories: new Map([['FR-MET', { scale: 1.2, translation: [10, -5] }]]),
    }

    const query = serializeSharedLink(link)
    expect(query.preset).toBe('france-inhabited-equal')
    expect(parseSharedLink(query)).toEqual(link)

    const withProposal: SharedLink = {
      ...link,
      proposal: { codes: ['FR-MET'], added: [], arrangement: 'insets-right', scaleMode: 'readable' },
    }
    expect(serializeSharedLink(withProposal).preset).toBeUndefined()
  })
})
