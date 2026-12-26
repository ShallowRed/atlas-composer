import type { GeoBounds } from '@atlas-composer/specification'
import type { GeoProjection } from 'd3-geo'
import type { TerritoryContours } from '@/core/examples'
import type { ProjectionFrame } from '@/core/frames'
import type { EntryPathsKey } from '@/services/rendering/cartographer-service'
import type { AtlasId } from '@/types/branded'
import { geoPath } from 'd3-geo'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { boundsPolygon, openAtlasWithCartographer, openFreeWorldWithCartographer, territoriesWithContours } from '@/__tests__/composite-utils'
import { readAtlasContours, readPresetFiles } from '@/__tests__/test-utils'
import { getAtlasConfig } from '@/core/atlases/registry'
import { islandsOfNeighbors, minWeightAt, neighborCountries, withoutIslands } from '@/core/geometry'
import { drawingOrder, isZoneCode, WORLD_BOX } from '@/core/zones'
import { Cartographer, samePathsKey } from '@/services/rendering/cartographer-service'
import { D3MapRenderer } from '@/services/rendering/d3-map-renderer'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useParameterStore } from '@/stores/parameters'
import { useProjectionStore } from '@/stores/projection'
import { useViewStore } from '@/stores/view'
import { createPresetId, createTerritoryCode } from '@/types/branded'

const FRANCE = 'france' as AtlasId
// The two territories have the same frame in this preset, so each one falls in the frame of the other
const CODES = ['FR-MF', 'FR-BL']
// A territory of the preset left out of the active territories
const INACTIVE = 'FR-MET'

function territoryInBounds(code: string): GeoJSON.Feature<GeoJSON.Polygon> {
  const territory = getAtlasConfig(FRANCE).compositeTerritories!.territories.find(candidate => candidate.code === code)!
  return boundsPolygon(territory.bounds!, { code, name: territory.name })
}

describe('drawing of the custom composite of france-inhabited-equal', () => {
  let features: GeoJSON.Feature<GeoJSON.Polygon>[]
  let cartographer: NonNullable<Awaited<ReturnType<typeof openAtlasWithCartographer>>['cartographer']>
  let svg: SVGSVGElement
  let frames: ProjectionFrame[]
  // The active territories in the order of the preset file
  const entryOrder = (JSON.parse(readPresetFiles().find(({ id }) => id === 'france-inhabited-equal')!.json) as { territories: { code: string }[] })
    .territories
    .map(({ code }) => code)
    .filter(code => CODES.includes(code))

  const render = () => cartographer.render({ width: 960, height: 500 })

  beforeAll(async () => {
    const geoDataStore = await openAtlasWithCartographer(FRANCE)
    features = CODES.map(territoryInBounds)
    // The preset sets its own active territories, so the test sets its codes after it
    await useCompositionStore().loadPreset({ presetId: createPresetId('france-inhabited-equal') })
    useViewStore().setActiveTerritories(CODES.map(createTerritoryCode))
    cartographer = geoDataStore.cartographer!
    vi.spyOn(cartographer.geoData, 'getTerritoriesData').mockReturnValue({
      type: 'FeatureCollection',
      features: [...features, territoryInBounds(INACTIVE)],
    })
    ;({ svg, frames } = await render())
  })

  // Drawn by each entry of the frame, the transparent fills of a territory would add up
  it('draws each territory of a shared frame once, in the group of its own entry, under the borders of both', () => {
    for (const feature of features) {
      const { code } = feature.properties!
      const drawn = [...svg.querySelectorAll(`g.territories path[data-territory="${code}"]`)]
      expect(drawn.map(path => path.getAttribute('data-entry'))).toEqual([code])
      expect(drawn[0]!.getAttribute('d')).toBe(geoPath(cartographer.customComposite!.getSubProjectionData(code)!.projection)(feature))
    }
    const borders = [...svg.querySelectorAll('g.borders path')].filter(path => path.getAttribute('d'))
    expect(borders.map(path => path.closest('g.entry')!.getAttribute('data-entry'))).toEqual([entryOrder.at(-1)])
  })

  // The basemap draws one frame per active territory, in the order of the entries, from the projections of this render
  it('gives the frames of the active territories only', () => {
    expect(frames.map(frame => frame.code)).toEqual(entryOrder)
    for (const frame of frames) {
      expect(frame.projection).toBe(cartographer.customComposite!.getSubProjectionData(frame.code)!.projection)
    }
  })

  it('reads the data of the active territories, and draws no path for another territory', () => {
    expect(cartographer.geoData.getTerritoriesData).toHaveBeenCalledWith(entryOrder)
    expect(svg.querySelector(`g.territories path[data-territory="${INACTIVE}"]`)).toBeNull()
    expect(frames.map(frame => frame.code)).not.toContain(INACTIVE)
  })

  it('draws both territories through each entry when their frames differ', async () => {
    const moved = createTerritoryCode(CODES[0]!)
    const [x, y] = useParameterStore().getEffectiveParameters(moved).translateOffset ?? [0, 0]
    useParameterStore().setTerritoryParameter(moved, 'translateOffset', [x + 1, y])
    const { svg: apart } = await render()
    useParameterStore().setTerritoryParameter(moved, 'translateOffset', [x, y])

    for (const { properties } of features) {
      expect([...apart.querySelectorAll(`g.territories path[data-territory="${properties!.code}"]`)].map(path => path.getAttribute('data-entry'))).toEqual(entryOrder)
    }
  })

  it('draws the borders of a shared frame in the last entry that draws a territory', async () => {
    const [drawn] = entryOrder
    vi.mocked(cartographer.geoData.getTerritoriesData).mockReturnValueOnce({ type: 'FeatureCollection', features: features.filter(({ properties }) => properties!.code === drawn) })
    const { svg: partial } = await render()

    const borders = [...partial.querySelectorAll('g.borders path')].filter(path => path.getAttribute('d'))
    expect(borders.map(path => path.closest('g.entry')!.getAttribute('data-entry'))).toEqual([drawn])
  })

  it('draws an empty map without an active territory', async () => {
    useViewStore().setActiveTerritories([])
    const empty = await render()
    expect(empty.svg.querySelectorAll('g.territories path')).toHaveLength(0)
    expect(empty.frames).toEqual([])
    expect(cartographer.lastProjection).toBeNull()
  })
})

// The topology of each atlas built from world-atlas at 50m by toTopology, as pnpm geodata:prepare builds the files of src/public/data, which
// are not versioned. A computed specifier keeps scripts/ out of the program of src/tsconfig.json, whose options differ from scripts/tsconfig.json.
const PREPARE = '#scripts/geodata/prepare'
const { toTopology } = await import(PREPARE) as { toTopology: (territories: TerritoryContours) => unknown }

describe.each(readPresetFiles().filter(preset => preset.type === 'composite-custom'))('drawing of the custom composite of $id through each entry', ({ id, atlasId, json }) => {
  let cartographer: NonNullable<Awaited<ReturnType<typeof openAtlasWithCartographer>>['cartographer']>
  let svg: SVGSVGElement
  let entries: { code: string, projection: GeoProjection }[]
  // The geometries of the territories drawn, each simplified with the weight of its code at the sub-projection of its entry, or of the zone that shows it
  let geometries: Map<string, GeoJSON.Feature>
  const renderOptions = { width: 960, height: 500 }
  const { territories } = JSON.parse(json) as { territories: { code: string, bounds?: GeoBounds }[] }
  const fileOrder = territories.map(({ code }) => code)

  beforeAll(async () => {
    const geoDataStore = await openAtlasWithCartographer(atlasId)
    await useCompositionStore().loadPreset({ presetId: createPresetId(id) })
    cartographer = geoDataStore.cartographer!
    const topology = toTopology(readAtlasContours(atlasId))
    vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(url === cartographer.geoData.config.dataPath ? topology : {})))
    await cartographer.init()
    ;({ svg } = await cartographer.render(renderOptions))

    entries = cartographer.customComposite!.getAllSubProjectionData().map(({ territoryCode, projection }) => ({ code: territoryCode, projection }))
    const weights = new Map(entries.flatMap(({ code, projection }) => {
      const centroid = cartographer.geoData.centroid(code)
      return centroid ? [[code, minWeightAt(projection, centroid)] as const] : []
    }))
    // A territory without entry keeps the detail that the most enlarged zone asks for
    const zones = entries.filter(({ code }) => isZoneCode(code))
    const inZones = zones.length > 0 ? cartographer.geoData.territoryCodes().filter(code => !fileOrder.includes(code)) : []
    inZones.forEach(code => weights.set(code, Math.min(...zones.map(({ projection }) => minWeightAt(projection, cartographer.geoData.centroid(code)!)))))
    const simplified = cartographer.geoData.simplified(weights)
    // A territory smaller than the simplification keeps, such as the reef of Ceva-i-Ra on the map of the Pacific, is drawn as the source gives it
    geometries = new Map([...weights.keys()].map(code => [code, simplified.feature(code) ?? cartographer.geoData.getTerritoriesData([code]).features[0]!]))
  })

  afterAll(() => {
    vi.unstubAllGlobals()
  })

  const pathOf = (entry: string, territory: string) => svg.querySelector(`g.entry[data-entry="${entry}"] g.territories path[data-entry="${entry}"][data-territory="${territory}"]`)

  it('draws the geometry of each entry in its own group through the sub-projection of the entry', () => {
    for (const { code, projection } of entries) {
      const geometry = geometries.get(code)
      if (!geometry) {
        // A territory without a geometry at 50m
        expect(pathOf(code, code)).toBeNull()
        continue
      }
      const path = pathOf(code, code)
      if (path) {
        expect(path.getAttribute('d')).toBe(geoPath(projection)(geometry))
      }
    }
  })

  it('draws once each path that the sub-projections give, in the group of its own entry when it has one', () => {
    const groupsOf = new Map<string, { entry: string, territory: string }[]>()
    for (const { code: entry, projection } of entries) {
      for (const [territory, geometry] of geometries) {
        const d = geoPath(projection)(geometry)
        if (d) {
          groupsOf.set(d, [...groupsOf.get(d) ?? [], { entry, territory }])
        }
      }
    }
    const drawn = [...svg.querySelectorAll('g.entry g.territories path')].map(path => path.getAttribute('d')!)

    expect(drawn.sort()).toEqual([...groupsOf.keys()].sort())
    for (const places of groupsOf.values()) {
      const { entry, territory } = places.find(place => place.entry === place.territory) ?? places[0]!
      expect(pathOf(entry, territory), `${territory} in ${entry}`).not.toBeNull()
    }
  })

  it('draws one group per entry, the zones before the territories that cover them, with its fills then its borders', () => {
    const groups = [...svg.querySelectorAll(':scope > g.entry')]
    const drawn = drawingOrder(territories, ({ code, bounds }) => ({ code: createTerritoryCode(code), bounds })).map(({ code }) => code)

    expect(groups.map(group => group.getAttribute('data-entry'))).toEqual(drawn.filter(code => entries.some(entry => entry.code === code)))
    expect(entries.map(({ code }) => code)).toEqual(drawn.filter(code => useViewStore().activeTerritoryCodes.has(createTerritoryCode(code))))
    for (const group of groups) {
      expect([...group.children].map(child => child.getAttribute('class'))).toEqual(['territories', 'borders'])
    }
  })

  // The map that a new cartographer draws from the same stores
  async function freshRender(): Promise<SVGSVGElement> {
    const fresh = new Cartographer(cartographer.geoData.config, {
      entryProvider: useCompositionEntriesStore().entryProvider,
      parameterProvider: useParameterStore().parameterProvider,
      activeTerritoryProvider: useViewStore().activeTerritoryProvider,
      referenceScale: useProjectionStore().referenceScale,
    })
    await fresh.init()
    return (await fresh.render(renderOptions)).svg
  }

  const paths = (map: SVGSVGElement) => [...map.querySelectorAll('g.entry path')].map(path => path.getAttribute('d'))

  it('recomputes the paths of the moved entry only, as a new cartographer draws them', async () => {
    const moved = entries[0]!.code
    const [x, y] = useParameterStore().getEffectiveParameters(createTerritoryCode(moved)).translateOffset ?? [0, 0]
    useParameterStore().setTerritoryParameter(createTerritoryCode(moved), 'translateOffset', [x + 12, y - 7])
    const entryPaths = vi.spyOn(D3MapRenderer, 'entryPaths')
    const kept = (await cartographer.render(renderOptions)).svg
    const computed = entryPaths.mock.calls.map(([, projection]) => projection)
    entryPaths.mockRestore()

    const drawn = await freshRender()

    expect(paths(kept)).toEqual(paths(drawn))
    expect(computed).toEqual([cartographer.customComposite!.getSubProjectionData(moved)!.projection])
  })

  // The applied parameters change with the projection, and the test compares the whole map with a new cartographer
  it('recomputes the paths of an entry whose projection changes, as a new cartographer draws them', async () => {
    const changed = createTerritoryCode(entries[0]!.code)
    const projectionId = useParameterStore().getEffectiveParameters(changed).projectionId === 'mercator' ? 'equirectangular' : 'mercator'
    useParameterStore().setTerritoryParameter(changed, 'projectionId', projectionId)
    const kept = (await cartographer.render(renderOptions)).svg

    const drawn = await freshRender()

    expect(paths(kept)).toEqual(paths(drawn))
  })

  // The scale of an entry changes the simplification of its territory, which the other entries draw too while their own parameters stay
  it('recomputes the paths of a territory drawn in another entry when the scale of its own entry changes, as a new cartographer draws them', async () => {
    const scaled = createTerritoryCode(entries.at(-1)!.code)
    const scaleMultiplier = useParameterStore().getEffectiveParameters(scaled).scaleMultiplier ?? 1
    useParameterStore().setTerritoryParameter(scaled, 'scaleMultiplier', scaleMultiplier * 1.5)
    const kept = (await cartographer.render(renderOptions)).svg
    const drawn = await freshRender()

    expect(paths(kept)).toEqual(paths(drawn))
  })

  it('keeps no paths of an entry that leaves the composition', async () => {
    const left = createTerritoryCode(entries.at(-1)!.code)
    useViewStore().removeTerritoryFromComposite(left)
    await cartographer.render(renderOptions)
    // The memory of the paths is private: the test reads it to check what no drawing shows
    const kept = (cartographer as unknown as { entryPaths: Map<string, unknown> }).entryPaths

    expect([...kept.keys()]).not.toContain(left)
    useCompositionStore().addTerritoryToComposite(left)
  })
})

describe('drawing of a territory that an inset enlarges', () => {
  afterAll(() => {
    vi.unstubAllGlobals()
  })

  it('keeps the points that the scale of the inset asks for, also in a neighbor that the inset shows', async () => {
    const { cartographer } = await openAtlasWithCartographer('japan' as AtlasId)
    await useCompositionStore().loadPreset({ presetId: createPresetId('japan-claimed-adjusted') })
    const topology = toTopology(readAtlasContours('japan' as AtlasId))
    vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(url === cartographer!.geoData.config.dataPath ? topology : {})))
    await cartographer!.init()
    const inset = useCompositionStore().addZone([[139.5, 40.4], [141.6, 41.6]])
    useParameterStore().setTerritoryParameter(inset, 'scaleMultiplier', 20)
    const simplified = vi.spyOn(cartographer!.geoData, 'simplified')
    await cartographer!.render({ width: 960, height: 500 })
    const [weights] = simplified.mock.calls.at(-1)!
    const weightIn = (entry: string, territory: string) => minWeightAt(cartographer!.customComposite!.getSubProjectionData(entry)!.projection, cartographer!.geoData.centroid(territory)!)

    for (const shown of ['JP-MAIN', 'JP-01']) {
      expect(weights.get(shown)).toBe(weightIn(inset, shown))
      expect(weights.get(shown)).toBeLessThan(weightIn(shown, shown))
    }
    expect(weights.get('JP-RYU')).toBe(weightIn('JP-RYU', 'JP-RYU'))
  })
})

describe('drawing of two territories with the same geometry and the same parameters', () => {
  afterAll(() => {
    vi.unstubAllGlobals()
  })

  it('keeps the path of each one in its own entry, and draws their borders once', async () => {
    const { cartographer } = await openAtlasWithCartographer(FRANCE)
    await useCompositionStore().loadPreset({ presetId: createPresetId('france-departments-equal') })
    const topology = toTopology(readAtlasContours(FRANCE))
    vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(url === cartographer!.geoData.config.dataPath ? topology : {})))
    await cartographer!.init()
    const copies = ['FR-PF', 'FR-PF-2']
    copies.forEach(code => useCompositionStore().addTerritoryToComposite(createTerritoryCode(code)))
    const { svg } = await cartographer!.render({ width: 960, height: 500 })
    const groups = copies.map(code => svg.querySelector(`g.entry[data-entry="${code}"]`)!)
    const pathsIn = (group: Element, layer: string) => [...group.querySelectorAll(`g.${layer} path`)].map(path => path.getAttribute('d')).filter(Boolean)
    const [first, second] = groups.map((group, index) => group.querySelector(`path[data-territory="${copies[index]}"]`)?.getAttribute('d'))

    expect(first).toBeTruthy()
    expect(second).toBe(first)
    expect(groups.flatMap(group => pathsIn(group, 'borders'))).toHaveLength(1)
  })
})

// The cartographer of the geoData store, as its state unwraps it
type StoreCartographer = NonNullable<Awaited<ReturnType<typeof openAtlasWithCartographer>>['cartographer']>

const neighborsRenderOptions = { width: 960, height: 500 }

// The cartographer of a composite-custom preset, initialized on the contours of its atlas, and the neighbor countries that it receives
async function openPresetWithNeighbors(presetId: string, atlasId: AtlasId) {
  const geoDataStore = await openAtlasWithCartographer(atlasId)
  await useCompositionStore().loadPreset({ presetId: createPresetId(presetId) })
  const cartographer = geoDataStore.cartographer!
  const topology = toTopology(readAtlasContours(atlasId))
  vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(url === cartographer.geoData.config.dataPath ? topology : {})))
  await cartographer.init()
  const neighbors = neighborCountries(readAtlasContours('world'), readAtlasContours(atlasId).features)
  cartographer.setNeighbors(neighbors)
  return { cartographer, neighbors }
}

// The entries whose sub-projection has a clipExtent, in the order of the entries
function framedEntriesOf(cartographer: StoreCartographer) {
  return cartographer.customComposite!.getAllSubProjectionData()
    .filter(({ projection }) => projection.clipExtent())
    .map(({ territoryCode, projection }) => ({ code: territoryCode, projection }))
}

describe.each(readPresetFiles().filter(preset => preset.type === 'composite-custom'))('drawing of the neighbor countries of the custom composite of $id', ({ id, atlasId, json }) => {
  const entryCodes = (JSON.parse(json) as { territories: { code: string }[] }).territories.map(({ code }) => code)
  let cartographer: StoreCartographer
  let neighbors: GeoJSON.Feature[]
  const render = async () => (await cartographer.render(neighborsRenderOptions)).svg

  beforeAll(async () => {
    ({ cartographer, neighbors } = await openPresetWithNeighbors(id, atlasId))
  })

  afterAll(() => {
    vi.unstubAllGlobals()
  })

  const framedEntries = () => framedEntriesOf(cartographer)

  const neighborPaths = (map: SVGSVGElement) => [...map.querySelectorAll('g.world path')].map(path => path.getAttribute('d'))

  it('draws the neighbors of each framed entry through its sub-projection, in a group under the entries that the pointer ignores', async () => {
    const svg = await render()
    const framed = framedEntries().map(({ code }) => String(code))
    const drawnInZones = framed.some(isZoneCode)
    const territories = readAtlasContours(atlasId, '10m').features.filter(({ properties }) => framed.includes(properties.code) || (drawnInZones && !entryCodes.includes(properties.code)))
    const around = withoutIslands(neighbors, islandsOfNeighbors(neighbors, territories))
    const layer = svg.querySelector(':scope > g.world-layer')!
    const children = [...svg.children]

    expect(children.indexOf(layer)).toBeLessThan(children.findIndex(child => child.matches('g.entry')))
    expect(layer.getAttribute('pointer-events')).toBe('none')
    const groups = [...layer.querySelectorAll(':scope > g.world')]
    expect(groups.map(group => group.getAttribute('data-entry'))).toEqual(framedEntries().map(({ code }) => code))
    const drawn: string[] = []
    for (const [index, { projection }] of framedEntries().entries()) {
      // A frame that several entries share shows the neighbors once
      const expected = around.map(feature => geoPath(projection)(feature)).filter(d => d !== null && !drawn.includes(d))
      expect([...groups[index]!.querySelectorAll('path')].map(path => path.getAttribute('d'))).toEqual(expected)
      drawn.push(...expected as string[])
    }
  })

  it('draws no layer of neighbors without neighbors', async () => {
    cartographer.setNeighbors([])
    const svg = await render()
    cartographer.setNeighbors(neighbors)

    expect(svg.querySelector('g.world-layer')).toBeNull()
  })

  it('recomputes the neighbors of the moved entry only, as a new cartographer draws them', async () => {
    await render()
    const moved = createTerritoryCode(framedEntries()[0]!.code)
    const [x, y] = useParameterStore().getEffectiveParameters(moved).translateOffset ?? [0, 0]
    useParameterStore().setTerritoryParameter(moved, 'translateOffset', [x + 12, y - 7])
    const spy = vi.spyOn(D3MapRenderer, 'neighborPaths')
    const kept = await render()
    const computed = spy.mock.calls.map(([, projection]) => projection)
    spy.mockRestore()

    const fresh = new Cartographer(cartographer.geoData.config, {
      entryProvider: useCompositionEntriesStore().entryProvider,
      parameterProvider: useParameterStore().parameterProvider,
      activeTerritoryProvider: useViewStore().activeTerritoryProvider,
      referenceScale: useProjectionStore().referenceScale,
    })
    await fresh.init()
    fresh.setNeighbors(neighbors)

    expect(neighborPaths(kept)).toEqual(neighborPaths((await fresh.render(neighborsRenderOptions)).svg))
    expect(computed).toEqual([cartographer.customComposite!.getSubProjectionData(moved)!.projection])
  })

  // The scale of an entry changes the simplification of its territory in the other entries, which the neighbors do not depend on
  it('keeps the neighbors of the other entries when the scale of an entry changes', async () => {
    const before = await render()
    const scaled = createTerritoryCode(framedEntries().at(-1)!.code)
    const scaleMultiplier = useParameterStore().getEffectiveParameters(scaled).scaleMultiplier ?? 1
    useParameterStore().setTerritoryParameter(scaled, 'scaleMultiplier', scaleMultiplier * 1.5)
    const spy = vi.spyOn(D3MapRenderer, 'neighborPaths')
    const after = await render()
    const computed = spy.mock.calls.map(([, projection]) => projection)
    spy.mockRestore()

    expect(computed).toEqual([cartographer.customComposite!.getSubProjectionData(scaled)!.projection])
    const others = (map: SVGSVGElement) => [...map.querySelectorAll(`g.world:not([data-entry="${scaled}"]) path`)].map(path => path.getAttribute('d'))
    expect(others(after)).toEqual(others(before))
  })

  // A checked territory changes the codes of the layer, which the neighbors depend on for an island of a neighbor country only
  it('keeps the neighbors of each entry when a territory is unchecked', async () => {
    await render()
    const view = useViewStore()
    const checked = [...view.activeTerritoryCodes]
    const spy = vi.spyOn(D3MapRenderer, 'neighborPaths')
    view.setActiveTerritories(checked.slice(0, -1))
    await render()
    const computed = spy.mock.calls.length
    spy.mockRestore()
    view.setActiveTerritories(checked)

    expect(computed).toBe(0)
  })
})

describe('neighbor countries traced in the frames of the custom composite of france-inhabited-adjusted', () => {
  afterAll(() => {
    vi.unstubAllGlobals()
  })

  it('traces in an entry only the neighbors whose box meets the box of its frame', async () => {
    const { cartographer, neighbors } = await openPresetWithNeighbors('france-inhabited-adjusted', FRANCE)
    const spy = vi.spyOn(D3MapRenderer, 'neighborPaths')
    await cartographer.render(neighborsRenderOptions)
    const traced = spy.mock.calls.map(([geometries]) => geometries.filter(Boolean).length)
    spy.mockRestore()

    expect(traced).toHaveLength(framedEntriesOf(cartographer).length)
    expect(Math.min(...traced)).toBeLessThan(neighbors.length)
  })
})

describe('claimed territories of the custom composite of japan-claimed-adjusted', () => {
  afterAll(() => {
    vi.unstubAllGlobals()
  })

  it('draws once the borders of each frame and those of its claimed territories', async () => {
    const { cartographer } = await openPresetWithNeighbors('japan-claimed-adjusted', 'japan' as AtlasId)
    const { svg } = await cartographer.render(neighborsRenderOptions)
    const borders = [...svg.querySelectorAll('g.borders path')].map(path => path.getAttribute('d'))
    const entriesWithBorders = [...svg.querySelectorAll('g.entry')].filter(entry => entry.querySelector('g.borders path')).map(entry => entry.getAttribute('data-entry'))

    expect(new Set(borders).size).toBe(borders.length)
    // One entry for the frame of Honshu, Hokkaido and the Southern Kurils, which has both borders
    expect(borders).toHaveLength(entriesWithBorders.length + 1)
  })

  it('draws the Southern Kurils with Russia while their territory is unchecked', async () => {
    const { cartographer, neighbors } = await openPresetWithNeighbors('japan-claimed-adjusted', 'japan' as AtlasId)
    const kurils = createTerritoryCode('JP-KUR')
    const russia = neighbors.find(({ properties }) => properties?.id === '643')!
    const drawsWholeRussia = async () => {
      const { svg } = await cartographer.render(neighborsRenderOptions)
      const { projection } = cartographer.customComposite!.getSubProjectionData('JP-MAIN')!
      return [...svg.querySelectorAll('g.world[data-entry="JP-MAIN"] path')].some(path => path.getAttribute('d') === geoPath(projection)(russia))
    }

    expect(await drawsWholeRussia()).toBe(false)
    useViewStore().removeTerritoryFromComposite(kurils)
    expect(await drawsWholeRussia()).toBe(true)
    useCompositionStore().addTerritoryToComposite(kurils)
    expect(await drawsWholeRussia()).toBe(false)
  })
})

describe.each(['europe-adjusted-west', 'europe-adjusted-east'])('territories without entry in the zone of %s', (id) => {
  const EUROPE = 'europe' as AtlasId

  afterAll(() => {
    vi.unstubAllGlobals()
  })

  async function openEurope() {
    const geoDataStore = await openAtlasWithCartographer(EUROPE)
    await useCompositionStore().loadPreset({ presetId: createPresetId(id) })
    geoDataStore.territoriesData = territoriesWithContours(EUROPE)
    const cartographer = geoDataStore.cartographer!
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(toTopology(readAtlasContours(EUROPE)))))
    await cartographer.init()
    const { width, height } = useProjectionStore().canvasDimensions!
    const drawnInZone = async () => {
      const { svg } = await cartographer.render({ width, height })
      return [...svg.querySelectorAll('g.entry[data-entry="ZZ-1"] g.territories path')].map(path => path.getAttribute('data-territory')!)
    }
    return { geoDataStore, drawnInZone }
  }

  it('draws the territories that the GeoJSON export places in the zone', async () => {
    const { geoDataStore, drawnInZone } = await openEurope()
    const exported = await geoDataStore.exportGeoJson()
    const features = exported.ok ? JSON.parse(exported.value.content).features as GeoJSON.Feature[] : []
    const exportedInZone = features.filter(({ properties }) => properties!.frame === 'ZZ-1').map(({ properties }) => properties!.code as string)
    const entryCodes = useCompositionEntriesStore().entries.map(({ code }) => code as string)

    expect(exportedInZone.length).toBeGreaterThan(30)
    expect((await drawnInZone()).filter(code => !entryCodes.includes(code)).sort()).toEqual(exportedInZone.sort())
  })

  it('leaves out of the zone a territory that is unchecked', async () => {
    const { drawnInZone } = await openEurope()
    const malta = createTerritoryCode('MT')

    expect(await drawnInZone()).toContain(malta)
    useViewStore().removeTerritoryFromComposite(malta)
    expect(await drawnInZone()).not.toContain(malta)
  })
})

describe('key of the paths of an entry', () => {
  const key: EntryPathsKey = { projectionId: 'mercator', parameters: '[0]', topology: {}, codes: '["AA"]' }

  it('is the same key only when each field is the same', () => {
    expect(samePathsKey(key, { ...key })).toBe(true)
    expect(samePathsKey(key, { ...key, projectionId: 'equirectangular' })).toBe(false)
    expect(samePathsKey(key, { ...key, parameters: '[1]' })).toBe(false)
    expect(samePathsKey(key, { ...key, topology: {} })).toBe(false)
    expect(samePathsKey(key, { ...key, codes: '["BB"]' })).toBe(false)
  })
})

describe('drawing of the countries of the world in the free world', () => {
  afterAll(() => {
    vi.unstubAllGlobals()
  })

  async function openWithCountries() {
    const geoDataStore = await openFreeWorldWithCartographer()
    const cartographer = geoDataStore.cartographer!
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(toTopology(readAtlasContours('world')))))
    await cartographer.init()
    cartographer.setNeighbors(neighborCountries(readAtlasContours('world'), []))
    return cartographer
  }

  // zoomForFrame gives a frame marked isWorld a lowest level of tiles
  it('marks the frame of a zone that covers the world', async () => {
    const cartographer = await openWithCountries()
    const world = useCompositionStore().addZone(WORLD_BOX)

    const { frames } = await cartographer.render(neighborsRenderOptions)

    expect(frames.find(({ code }) => code === world)?.isWorld).toBe(true)
  })

  it('draws the main map, then each zone after the zones that contain it', async () => {
    const cartographer = await openWithCountries()
    const compositionStore = useCompositionStore()
    const guadeloupe = compositionStore.addZone([[-62, 15.8], [-61, 16.6]])
    const antilles = compositionStore.addZone([[-63, 14], [-60, 18]])
    const caribbean = compositionStore.addZone([[-90, 7], [-58, 28]])
    compositionStore.recomposeProposal({ mainMap: caribbean })

    const { svg, frames } = await cartographer.render(neighborsRenderOptions)

    expect(frames.map(({ code }) => code)).toEqual([caribbean, antilles, guadeloupe])
    expect([...svg.querySelectorAll<SVGGElement>('g.world')].map(group => group.dataset.entry)).toEqual([caribbean, antilles, guadeloupe])
  })

  it('draws, in the group of a zone, each country whose box meets the box of its frame', async () => {
    const cartographer = await openWithCountries()
    const code = useCompositionStore().addZone([[5, 43.5], [16, 48.5]])
    const world = readAtlasContours('world').features

    const svg = (await cartographer.render(neighborsRenderOptions)).svg
    const drawn = svg.querySelectorAll(`g.world[data-entry="${code}"] path`).length

    expect(cartographer.neighbors).toHaveLength(world.length)
    expect(svg.querySelectorAll('g.territories path')).toHaveLength(0)
    expect(drawn).toBeGreaterThan(5)
    expect(drawn).toBeLessThan(world.length)
  })

  // The frame of Chukotka crosses the meridian 180 and has no box, so its countries are traced whole; Svalbard and the Antarctic Peninsula lie far from the main polygon of their country, which is left out
  it('draws each country through the frame of a zone as d3 draws its whole geometry, with the polygons of a country outside the frame left out of the trace', async () => {
    const cartographer = await openWithCountries()
    const compositionStore = useCompositionStore()
    const codes = [
      [[170, 62], [-170, 70]],
      [[10, 76], [30, 81]],
      [[-70, -70], [-55, -62]],
    ].map(bounds => compositionStore.addZone(bounds as GeoBounds))
    const spy = vi.spyOn(D3MapRenderer, 'neighborPaths')

    const svg = (await cartographer.render(neighborsRenderOptions)).svg
    const traced = spy.mock.calls.flatMap(([geometries]) => geometries)
    spy.mockRestore()

    for (const { code, projection } of framedEntriesOf(cartographer).filter(({ code }) => codes.includes(createTerritoryCode(code)))) {
      expect([...svg.querySelectorAll(`g.world[data-entry="${code}"] path`)].map(path => path.getAttribute('d')))
        .toEqual(cartographer.neighbors.map(feature => geoPath(projection)(feature)).filter(Boolean))
    }
    const wholes = new Set(cartographer.neighbors.map(feature => feature.geometry))
    expect(traced.some(geometry => geometry && !wholes.has(geometry))).toBe(true)
  })
})
