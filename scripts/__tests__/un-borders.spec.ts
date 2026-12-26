import type { CutLine, CutLines } from '#scripts/geodata/un-borders'
import { readFileSync } from 'node:fs'
import { geoArea, geoContains } from 'd3-geo'
import { beforeAll, describe, expect, it } from 'vitest'
import { loadConfig } from '#scripts/config/loader'
import { prepareAtlasData } from '#scripts/geodata/prepare'
import { countriesOfUnMaps } from '#scripts/geodata/un-borders'
import { readWorldData } from '#scripts/utils/ne-data'
import { EARTH_RADIUS_KM, kilometers } from '../../packages/preset-library/src/polygons.js'
import { polygonsOf } from '../../packages/preset-library/src/rewind.js'

type Countries = ReturnType<typeof countriesOfUnMaps>
type Place = [longitude: number, latitude: number]

const LINES: CutLines = JSON.parse(readFileSync('configs/un-borders.json', 'utf8'))

// The eastern side of the Golan at 50m follows the border of world-atlas, east of the piece of Natural Earth 5, which leaves the zone of the United Nations out
const GOLAN_KM2 = 1595

const areaOf = (feature: Countries[number]) => geoArea(feature) * EARTH_RADIUS_KM ** 2
const areaOfAll = (countries: Countries) => countries.reduce((sum, country) => sum + areaOf(country), 0)
const countryAt = (countries: Countries, place: Place) => countries.filter(country => geoContains(country, place)).map(({ properties }) => properties.name)

// A place, its country by de facto control, and its country on the maps of the United Nations
const PLACES: [name: string, place: Place, deFacto: string, unMaps: string][] = [
  ['Pristina', [21.16, 42.66], 'Kosovo', 'Serbia'],
  ['Hargeisa', [44.06, 9.56], 'Somaliland', 'Somalia'],
  ['Kyrenia', [33.32, 35.31], 'N. Cyprus', 'Cyprus'],
  ['Diego Garcia', [72.42, -7.3], 'Br. Indian Ocean Ter.', 'Mauritius'],
  ['Simferopol', [34.1, 44.95], 'Russia', 'Ukraine'],
  ['Laayoune', [-13.0, 27.1], 'Morocco', 'W. Sahara'],
  ['Katzrin', [35.7, 32.99], 'Israel', 'Syria'],
  ['Ilemi', [35.4, 5], 'Kenya', 'S. Sudan'],
  ['Halaib', [35.6, 22.35], 'Egypt', 'Sudan'],
  ['Bir Tawil', [33.7, 21.87], 'Sudan', 'Egypt'],
  ['Srinagar', [74.8, 34.08], 'India', 'Jammu and Kashmir'],
  ['Gilgit', [74.31, 35.92], 'Pakistan', 'Jammu and Kashmir'],
  ['Muzaffarabad', [73.6, 34.4], 'Pakistan', 'Jammu and Kashmir'],
  ['Siachen', [77, 35.45], 'Siachen Glacier', 'Jammu and Kashmir'],
  ['Aksai Chin', [79.15, 35.06], 'China', 'Aksai Chin'],
  ['Itanagar', [93.62, 27.1], 'India', 'Arunachal Pradesh'],
  ['Abyei', [28.4, 9.77], 'Sudan', 'Abyei'],
  ['Kunashir', [145.95, 44.15], 'Russia', 'Kunashir, Shikotan and Habomai'],
  ['Shikotan', [146.74, 43.79], 'Russia', 'Kunashir, Shikotan and Habomai'],
  ['Habomai', [146.32, 43.634], 'Russia', 'Kunashir, Shikotan and Habomai'],
  // Places whose country both give
  ['Iturup', [147.8, 45.05], 'Russia', 'Russia'],
  ['Taipei', [121.4, 24.9], 'Taiwan', 'Taiwan'],
  ['Ramallah', [35.2, 31.9], 'Palestine', 'Palestine'],
  ['Donetsk', [37.8, 48], 'Ukraine', 'Ukraine'],
  ['Sukhumi', [41.2, 43], 'Georgia', 'Georgia'],
  ['Tiraspol', [29.6, 46.84], 'Moldova', 'Moldova'],
  ['Stepanakert', [46.75, 39.82], 'Azerbaijan', 'Azerbaijan'],
  ['Stanley', [-58.5, -51.75], 'Falkland Is.', 'Falkland Is.'],
  ['Lahore', [74.3, 31.5], 'Pakistan', 'Pakistan'],
  ['Damascus', [36.3, 33.5], 'Syria', 'Syria'],
]

// The edges that a single polygon has: the coasts
function coastEdges(countries: Countries): Set<string> {
  const counts = new Map<string, number>()
  for (const ring of countries.flatMap(({ geometry }) => polygonsOf(geometry)).flat()) {
    for (const [index, to] of ring.slice(1).entries()) {
      const edge = [ring[index]!.join(), to.join()].sort().join(' ')
      counts.set(edge, (counts.get(edge) ?? 0) + 1)
    }
  }
  return new Set([...counts].filter(([, count]) => count === 1).map(([edge]) => edge))
}

describe('countriesOfUnMaps', () => {
  let deFacto: Countries
  let unMaps: Countries

  beforeAll(async () => {
    deFacto = prepareAtlasData(await loadConfig('world'), await readWorldData('50m'), { resolution: '50m', created: '' }).territories.features
    unMaps = countriesOfUnMaps(deFacto, LINES)
  })

  it.each(PLACES)('attaches %s', (_name, place, ground, un) => {
    expect(countryAt(deFacto, place)).toEqual([ground])
    expect(countryAt(unMaps, place)).toEqual([un])
  })

  it('covers the same land, without a gap or an overlap', () => {
    expect(Math.abs(areaOfAll(unMaps) - areaOfAll(deFacto))).toBeLessThan(1)
  })

  it.each(LINES.features.map(({ properties }) => [properties.id, properties] as const))('separates %s with the area of its piece of Natural Earth', (id, { country, areaKm2 }) => {
    // world-atlas already draws the east of Western Sahara apart from Morocco
    const to = id === 'western-sahara' ? '732' : 'Piece'
    const countries = countriesOfUnMaps(deFacto.filter(feature => [country, to].includes(feature.id)), LINES, [{ to, lines: [id] }])
    const expected = id === 'golan' ? GOLAN_KM2 : areaKm2

    expect(Math.abs(areaOfAll(countries.filter(feature => feature.id === to)) - expected) / expected).toBeLessThan(0.01)
  })

  it('gives a vertex that ends a line to both sides of the border', () => {
    const before = coastEdges(deFacto)
    const added = [...coastEdges(unMaps)].filter(edge => !before.has(edge))

    // The line of Halaib ends on the coast of the Red Sea, and cuts one of its edges in two
    expect(added).toHaveLength(2)
    const [first, second] = added.map(edge => edge.split(' '))
    const shared = first!.find(vertex => second!.includes(vertex))!
    const halaib = LINES.features.find(({ properties }) => properties.id === 'halaib')!
    expect(kilometers(shared.split(',').map(Number), halaib.geometry.coordinates.at(-1)!)).toBeLessThan(3)
  })

  it('keeps the countries without attachment, and leaves the countries it receives as they are', () => {
    const before = structuredClone(deFacto)
    const nameOf = ({ properties }: Countries[number]) => properties.name
    countriesOfUnMaps(deFacto, LINES)

    expect(deFacto).toEqual(before)
    expect(unMaps.find(country => nameOf(country) === 'France')).toEqual(deFacto.find(country => nameOf(country) === 'France'))
    expect(unMaps.map(nameOf).filter(name => !deFacto.some(country => nameOf(country) === name)).sort()).toEqual(['Abyei', 'Aksai Chin', 'Arunachal Pradesh', 'Jammu and Kashmir', 'Kunashir, Shikotan and Habomai'])
    expect(deFacto.map(nameOf).filter(name => !unMaps.some(country => nameOf(country) === name)).sort()).toEqual(['Br. Indian Ocean Ter.', 'Kosovo', 'N. Cyprus', 'Siachen Glacier', 'Somaliland'])
  })

  it('refuses a line that ends far from the border, or whose area is in another country', () => {
    const replaced = (id: string, change: (line: CutLine) => CutLine): CutLines => ({ features: LINES.features.map(line => line.properties.id === id ? change(structuredClone(line)) : line) })

    expect(() => countriesOfUnMaps(deFacto, replaced('abyei', line => ({ ...line, geometry: { ...line.geometry, coordinates: line.geometry.coordinates.slice(1, -1) } })))).toThrow('The line abyei ends')
    expect(() => countriesOfUnMaps(deFacto, replaced('abyei', line => ({ ...line, properties: { ...line.properties, inside: [2, 47] } })))).toThrow('does not hold the area of the line abyei')
    expect(() => countriesOfUnMaps(deFacto, { features: LINES.features.slice(1) })).toThrow('no line')
  })
})
