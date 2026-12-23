import type { GeoProjection } from 'd3-geo'
import type { ProjectionFrame } from '@/core/frames'
import { readFileSync } from 'node:fs'
import { VectorTile } from '@mapbox/vector-tile'
import { geoArea, geoAzimuthalEqualArea, geoEqualEarth, geoMercator, geoStereographic } from 'd3-geo'
import { PbfReader, PbfWriter } from 'pbf'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FLAT_LAND_COLOR, MAX_FRAME_TILES, VECTOR_PALETTE, WATER_COLOR } from '@/core/basemap'

interface Drawing {
  canvas: FakeCanvas
  call: string
  // The scale of the context at the time of the call
  ratio: number
  color: string
  composite: string
  // The points of a path that is filled or stroked
  path: Array<[number, number]>
  args: unknown[]
}

// The drawings of a test on every canvas, in their order
let drawings: Drawing[] = []

// happy-dom draws no canvas: a context that answers each call, and opaque pixels for every tile
class FakeContext {
  fillStyle = ''
  globalCompositeOperation = 'source-over'
  private readonly canvas: FakeCanvas
  private ratios = [1]
  private path: Array<[number, number]> = []

  constructor(canvas: FakeCanvas) {
    this.canvas = canvas
  }

  private record(call: string, args: unknown[] = []) {
    drawings.push({ canvas: this.canvas, call, ratio: this.ratios.at(-1)!, color: this.fillStyle, composite: this.globalCompositeOperation, path: [], args })
  }

  createImageData(width: number, height: number) {
    return { data: new Uint8ClampedArray(width * height * 4) }
  }

  getImageData(_x: number, _y: number, width: number, height: number) {
    return { data: new Uint8ClampedArray(width * height * 4).fill(200) }
  }

  putImageData(...args: unknown[]) {
    this.record('putImageData', args)
  }

  drawImage(...args: unknown[]) {
    this.record('drawImage', args)
  }

  setTransform(...args: unknown[]) {
    this.record('setTransform', args)
  }

  resetTransform() {}
  scale(ratio: number) {
    this.ratios.push(this.ratios.pop()! * ratio)
  }

  save() {
    this.ratios.push(this.ratios.at(-1)!)
  }

  restore() {
    this.ratios.pop()
  }

  beginPath() {
    this.path = []
  }

  rect(...args: unknown[]) {
    this.record('rect', args)
  }

  clip() {}

  fillRect(...args: unknown[]) {
    this.record('fillRect', args)
  }

  fill() {
    this.record('fill')
    drawings.at(-1)!.path = this.path
  }

  stroke() {
    this.record('stroke')
    drawings.at(-1)!.path = this.path
  }

  setLineDash() {}
  moveTo(x: number, y: number) {
    this.path.push([x, y])
  }

  lineTo(x: number, y: number) {
    this.path.push([x, y])
  }

  closePath() {}
  arc() {}
  strokeText() {}
  fillText(...args: unknown[]) {
    this.record('fillText', args)
  }

  measureText(text: string) {
    return { width: text.length * 5 }
  }
}

class FakeCanvas {
  width: number
  height: number
  private readonly context: FakeContext

  constructor(width: number, height: number) {
    this.width = width
    this.height = height
    this.context = new FakeContext(this)
  }

  getContext() {
    return this.context
  }

  convertToBlob() {
    return Promise.resolve(new Blob(['image']))
  }
}

function frame(longitude: number, latitude: number, scale: number): ProjectionFrame {
  const extent: ProjectionFrame['extent'] = [[0, 0], [64, 32]]
  return { code: 'X', projection: geoMercator().scale(scale).center([longitude, latitude]).translate([32, 16]) as never, extent }
}

// The sides of the box around the points of a path
function box(path: Array<[number, number]>) {
  const [xs, ys] = [path.map(([x]) => x), path.map(([, y]) => y)]
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

const options = () => ({ width: 64, height: 32, pixelRatio: 1, palette: VECTOR_PALETTE, locale: 'fr', signal: new AbortController().signal })

let renderer: typeof import('@/services/rendering/basemap-renderer')
let fetchMock: ReturnType<typeof vi.fn>

beforeEach(async () => {
  drawings = []
  vi.stubGlobal('OffscreenCanvas', FakeCanvas)
  vi.stubGlobal('createImageBitmap', async () => ({ close() {} }))
  fetchMock = vi.fn(async () => new Response(new Blob(['tile'])))
  vi.stubGlobal('fetch', fetchMock)
  // A fresh module for each test: the tile cache lives in the module
  vi.resetModules()
  renderer = await import('@/services/rendering/basemap-renderer')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// The clips that the rest of the page reads on a projection during a render, whose clock makes it pause after each layer
async function clipsDuring(frame: ProjectionFrame, source: 'relief' | 'streets', renderOptions: Parameters<typeof renderer.renderBasemap>[2]) {
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now += 10)
  const projection = frame.projection as GeoProjection
  const clips = new Set<string>()
  const watch = setInterval(() => clips.add(JSON.stringify(projection.clipExtent())), 0)
  await renderer.renderBasemap([frame], source, renderOptions)
  clearInterval(watch)
  return [...clips.add(JSON.stringify(projection.clipExtent()))]
}

describe('renderBasemap', () => {
  it('draws nothing and requests nothing without a source', async () => {
    const result = await renderer.renderBasemap([frame(2, 48, 2000)], 'none', options())
    expect(result?.ok && result.value.missingTiles).toBe(0)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('requests no tile again for a second render or for the final pass', async () => {
    const frames = [frame(2, 48, 2000)]
    await renderer.renderBasemap(frames, 'imagery', { ...options(), pixelRatio: 0.5, zoomPixelRatio: 1 })
    const requests = fetchMock.mock.calls.length
    expect(requests).toBeGreaterThan(0)
    await renderer.renderBasemap(frames, 'imagery', options())
    expect(fetchMock.mock.calls.length).toBe(requests)
  })

  it('requests the tile of the last pixel of a frame at a high pixel ratio', async () => {
    // Four tiles meet in the last pixel of the image, before its center
    const projection = geoMercator().scale(100).translate([63.75, 31.75])
    await renderer.renderBasemap([{ code: 'X', projection, extent: [[0, 0], [64, 32]] }], 'imagery', { ...options(), pixelRatio: 3 })
    const urls = fetchMock.mock.calls.map(([url]) => String(url))
    const [zoom] = /\d+\/\d+\/\d+(?=\.\w+$)/.exec(urls[0]!)![0].split('/').map(Number)
    const middle = 2 ** zoom! / 2
    expect(urls.some(url => url.includes(`/${zoom}/${middle}/${middle}.`))).toBe(true)
  })

  it('limits the tiles of a projection that enlarges its edges without limit', async () => {
    const projection = geoStereographic().fitSize([800, 600], { type: 'Sphere' }) as never
    await renderer.renderBasemap([{ code: '*', projection, extent: [[0, 0], [800, 600]] }], 'imagery', { ...options(), width: 800, height: 600 })

    expect(fetchMock.mock.calls.length).toBeGreaterThan(0)
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(MAX_FRAME_TILES)
  })

  it('returns no image once interrupted', async () => {
    const controller = new AbortController()
    controller.abort()
    expect(await renderer.renderBasemap([frame(2, 48, 2000)], 'imagery', { ...options(), signal: controller.signal })).toBeNull()
  })

  it('shares a request between two renders, and the interruption of one leaves the other its image', async () => {
    const controller = new AbortController()
    const frames = [frame(10, 60, 2000)]
    const first = renderer.renderBasemap(frames, 'imagery', { ...options(), signal: controller.signal })
    const second = renderer.renderBasemap(frames, 'imagery', options())
    controller.abort()
    expect(await first).toBeNull()
    const result = await second
    expect(result?.ok).toBe(true)
    const urls = fetchMock.mock.calls.map(([url]) => String(url))
    expect(new Set(urls).size).toBe(urls.length)
  })

  it('fails when no tile loads, and counts the missing tiles when some do', async () => {
    fetchMock.mockImplementation(async () => new Response(null, { status: 404 }))
    const failed = await renderer.renderBasemap([frame(-60, 15, 2000)], 'imagery', options())
    expect(failed?.ok).toBe(false)
    expect(!failed?.ok && failed?.error.code).toBe('BASEMAP_TILES_FAILED')

    let calls = 0
    fetchMock.mockImplementation(async () => (calls++ % 2 === 0 ? new Response(new Blob(['tile'])) : new Response(null, { status: 404 })))
    const partial = await renderer.renderBasemap([frame(140, 36, 300)], 'imagery', options())
    expect(partial?.ok && partial.value.missingTiles).toBeGreaterThan(0)
  })

  it('reports a TileJSON that does not respond', async () => {
    fetchMock.mockImplementation(async () => new Response(null, { status: 503 }))
    const result = await renderer.renderBasemap([frame(2, 48, 2000)], 'streets', options())
    expect(!result?.ok && result?.error.code).toBe('BASEMAP_SOURCE_UNREACHABLE')
  })

  // Once the cache is full, the tiles of the first frame have left it and are requested again
  it('keeps the raster tiles within 48 MB', async () => {
    fetchMock.mockImplementation(async () => new Response(new Blob([new Uint8Array(4 * 1024 * 1024)])))
    const first = [frame(-170, 0, 3000)]
    await renderer.renderBasemap(first, 'imagery', options())
    const firstRequests = fetchMock.mock.calls.length
    for (let longitude = -160; longitude < 170; longitude += 10) {
      await renderer.renderBasemap([frame(longitude, 0, 3000)], 'imagery', options())
    }
    const before = fetchMock.mock.calls.length
    await renderer.renderBasemap(first, 'imagery', options())
    expect(fetchMock.mock.calls.length - before).toBe(firstRequests)
  })

  // About 330 renders decode the vector tiles, which can take more than the 5 seconds of vitest on a slow runner
  it('keeps 256 vector tiles at most', async () => {
    const tile = readFileSync('src/services/rendering/__tests__/fixtures/openmaptiles-9-320-274.pbf')
    fetchMock.mockImplementation(async (url: string) => (url.endsWith('/planet') ? Response.json({ tiles: ['https://tiles.test/{z}/{x}/{y}.pbf'] }) : new Response(tile)))
    const first = [frame(-170, 0, 20000)]
    await renderer.renderBasemap(first, 'streets', options())
    const firstRequests = fetchMock.mock.calls.length - 1
    for (const latitude of [-40, 0, 40]) {
      for (let longitude = -160; longitude < 170; longitude += 3) {
        await renderer.renderBasemap([frame(longitude, latitude, 20000)], 'streets', options())
      }
    }
    const before = fetchMock.mock.calls.length
    await renderer.renderBasemap(first, 'streets', options())
    expect(firstRequests).toBeGreaterThan(0)
    expect(fetchMock.mock.calls.length - before).toBe(firstRequests)
  }, 30_000)

  it('counts a tile whose body does not read as missing, and requests it again', async () => {
    fetchMock.mockImplementation(async () => {
      const response = new Response(new Blob(['tile']))
      vi.spyOn(response, 'blob').mockRejectedValue(new TypeError('body'))
      return response
    })
    const frames = [frame(30, -20, 2000)]
    const failed = await renderer.renderBasemap(frames, 'imagery', options())
    expect(!failed?.ok && failed?.error.code).toBe('BASEMAP_TILES_FAILED')
    const requests = fetchMock.mock.calls.length
    fetchMock.mockImplementation(async () => new Response(new Blob(['tile'])))
    const result = await renderer.renderBasemap(frames, 'imagery', options())
    expect(result?.ok).toBe(true)
    expect(fetchMock.mock.calls.length).toBeGreaterThan(requests)
  })
})

describe('renderBasemap of the streets', () => {
  const VECTOR_TILE = readFileSync('src/services/rendering/__tests__/fixtures/openmaptiles-9-320-274.pbf')
  const EXTENT: ProjectionFrame['extent'] = [[4.3, 4.3], [100.6, 50.6]]
  const streets = () => ({ ...options(), width: 128, height: 64, pixelRatio: 2 })
  // Mayotte at the zoom of the sample tile, whose west edge falls between the frame and the edge of its first whole pixel
  const mayotte = () => ({ code: 'YT', projection: geoMercator().scale(20_000).center([45, -12.78]).translate([4.2, 30]).clipExtent(EXTENT), extent: EXTENT })
  const calls = (name: string) => drawings.filter(({ call }) => call === name).map(({ args }) => args)

  beforeEach(() => {
    fetchMock.mockImplementation(async (url: string) => (url.endsWith('/planet') ? Response.json({ tiles: ['https://vector.test/{z}/{x}/{y}.pbf'] }) : new Response(VECTOR_TILE)))
  })

  it('draws a frame up to its whole pixels, with the tiles that they need, and leaves out a frame beyond the canvas', async () => {
    const beyond = { ...mayotte(), extent: [[130, 4], [150, 20]] as ProjectionFrame['extent'] }
    await renderer.renderBasemap([mayotte(), beyond], 'streets', streets())

    expect(calls('rect')).toEqual([[8, 8, 194, 94]])
    expect(calls('fillRect')).toEqual([[8, 8, 194, 94]])
    expect(box(drawings.flatMap(({ path }) => path))).toEqual([4, 4, 101, 51])
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toContain('https://vector.test/9/319/274.pbf')
  })

  it('writes the names of the cities at the scale of the image', async () => {
    await renderer.renderBasemap([mayotte()], 'streets', streets())
    const names = drawings.filter(({ call }) => call === 'fillText')
    expect(names.map(({ args }) => args[0])).toContain('Dzaoudzi')
    expect(new Set(names.map(({ ratio }) => ratio))).toEqual(new Set([2]))
  })

  it('gives the projection its own clip back while it waits, and at the end', async () => {
    expect(await clipsDuring(mayotte(), 'streets', streets())).toEqual([JSON.stringify(EXTENT)])
  })
})

describe('renderBasemap of the relief', () => {
  const VECTOR_TILE = readFileSync('src/services/rendering/__tests__/fixtures/openmaptiles-9-320-274.pbf')
  const respond = { tileJson: () => Response.json({ tiles: ['https://water.test/{z}/{x}/{y}.pbf'] }), water: () => new Response(VECTOR_TILE), elevations: () => new Response(new Blob(['tile'])) }
  // Four tiles meet at its center
  const ACROSS_TILES = frame(0, 0, 2000)
  const isWater = (url: string) => url.startsWith('https://water.test/')
  const requests = (matches: (url: string) => boolean) => fetchMock.mock.calls.filter(([url]) => matches(String(url))).length
  const serve = (responses: Partial<typeof respond> = {}) => fetchMock.mockImplementation(async (url: string) => {
    const { tileJson, water, elevations } = { ...respond, ...responses }
    return url.endsWith('/planet') ? tileJson() : isWater(url) ? water() : elevations()
  })
  const calls = (canvas: unknown) => drawings.filter(drawing => drawing.canvas === canvas && drawing.call !== 'setTransform').map(({ call, color, composite }) => ({ call, color, composite }))
  const images = () => drawings.filter(({ call }) => call === 'drawImage')

  beforeEach(() => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 512, height: 512, close() {} }))
    // 100 meters in every pixel
    vi.stubGlobal('VideoFrame', class {
      format = 'RGBA'
      allocationSize = () => 512 * 512 * 4
      copyTo = async (bytes: Uint8Array) => {
        for (let o = 0; o < bytes.length; o += 4) {
          bytes.set([128, 100, 0, 255], o)
        }
      }

      close() {}
    })
    serve()
  })

  it('lays the water, its line around the globe, then the flat land, under the relief of the frame, and keeps the globe', async () => {
    const result = await renderer.renderBasemap([frame(2, 48, 2000)], 'relief', options())
    expect(result?.ok && result.value.missingTiles).toBe(0)
    const [drawn] = images()
    const [layers] = drawn!.args as [unknown]
    expect(calls(layers)).toEqual([
      { call: 'putImageData', color: '', composite: 'source-over' },
      { call: 'fill', color: WATER_COLOR, composite: 'destination-over' },
      { call: 'stroke', color: WATER_COLOR, composite: 'destination-over' },
      { call: 'fillRect', color: FLAT_LAND_COLOR, composite: 'destination-over' },
      { call: 'fill', color: FLAT_LAND_COLOR, composite: 'destination-in' },
    ])
    expect(calls(drawn!.canvas).map(({ call }) => call)).toEqual(['drawImage'])
  })

  it('draws each frame from its own image, at the place of its whole pixels, in the order of the frames', async () => {
    const extent: ProjectionFrame['extent'] = [[40.4, 8.2], [60.5, 24.6]]
    const inset = { code: 'Y', projection: geoMercator().scale(2000).center([10, 60]).translate([32, 16]).clipExtent(extent), extent }
    await renderer.renderBasemap([frame(2, 48, 2000), inset], 'relief', { ...options(), pixelRatio: 2 })
    const [first, second] = images().map(({ args }) => args as [FakeCanvas, number, number])
    expect(first!.slice(1)).toEqual([0, 0])
    expect(second!.slice(1)).toEqual([80, 16])
    expect([second![0].width, second![0].height]).toEqual([41, 34])
    expect(first![0]).not.toBe(second![0])

    const layers = drawings.filter(({ canvas }) => canvas === second![0])
    const [relief] = layers.find(({ call }) => call === 'putImageData')!.args as [{ data: Uint8ClampedArray }]
    expect(relief.data).toHaveLength(41 * 34 * 4)
    expect(relief.data.every((value, index) => index % 4 !== 3 || value === 255)).toBe(true)
    // The water and the globe go one pixel past the whole pixels of the inset
    expect(layers.find(({ call }) => call === 'setTransform')?.args).toEqual([2, 0, 0, 2, -80, -16])
    expect(layers.filter(({ path }) => path.length > 0).map(({ call, path }) => [call, ...box(path)])).toEqual([
      ['fill', 39.5, 7.5, 61, 25.5],
      ['stroke', 39.5, 7.5, 61, 25.5],
      ['fill', 39.5, 7.5, 61, 25.5],
    ])
  })

  it('draws the Arctic Ocean north of the last tiles, and keeps the outline of the globe', async () => {
    serve({ water: () => new Response(null, { status: 503 }) })
    const projection = geoAzimuthalEqualArea().rotate([0, -90]).scale(100).translate([32, 16])
    await renderer.renderBasemap([{ code: 'X', projection, extent: [[0, 0], [64, 32]] }], 'relief', options())
    const farthest = drawings.filter(({ path }) => path.length > 0).map(({ path }) => Math.max(...path.map(([x, y]) => Math.hypot(x - 32, y - 16))))
    // The tiles of Web Mercator end at this latitude
    const [x, y] = projection([0, 85.0511])!
    const cap = Math.hypot(x - 32, y - 16)
    const globe = 2 * projection.scale()
    expect(farthest.map(Math.round)).toEqual([cap, globe, globe].map(Math.round))
  })

  it('follows the curve of the globe at its edge', async () => {
    const projection = geoEqualEarth().fitSize([960, 480], { type: 'Sphere' })
    await renderer.renderBasemap([{ code: '*', projection, extent: [[0, 0], [960, 480]], isWorld: true }], 'relief', { ...options(), width: 960, height: 480 })
    const { path } = drawings.find(({ composite }) => composite === 'destination-in')!
    // From the middle of each segment to the meridian of the edge, away from the straight lines of the poles
    const gaps = path.slice(1).flatMap(([x, y], i) => {
      const middle = [(x + path[i]![0]) / 2, (y + path[i]![1]) / 2] as const
      const [, latitude] = projection.invert!([480, middle[1]])!
      return Math.abs(latitude) < 89 ? [projection([179.999, latitude])![0] - Math.max(middle[0], 960 - middle[0])] : []
    })
    expect(gaps.length).toBeGreaterThan(0)
    expect(Math.max(...gaps)).toBeLessThan(0.25)
  })

  it('shows the water as the ground of a frame that misses a tile of water, and counts it', async () => {
    let served = 0
    serve({ water: () => (served++ === 0 ? new Response(null, { status: 503 }) : respond.water()) })
    const result = await renderer.renderBasemap([ACROSS_TILES], 'relief', options())
    expect(result?.ok && result.value.missingTiles).toBe(1)
    expect(drawings.filter(({ call }) => call === 'fillRect').map(({ color }) => color)).toEqual([WATER_COLOR])
  })

  it('draws the relief without the address of the water, and counts its tiles as missing', async () => {
    serve({ tileJson: () => new Response(null, { status: 503 }) })
    const result = await renderer.renderBasemap([frame(2, 48, 2000)], 'relief', options())
    const elevations = requests(url => !url.endsWith('/planet'))
    expect(requests(isWater)).toBe(0)
    expect(elevations).toBeGreaterThan(0)
    expect(result?.ok && result.value.missingTiles).toBe(elevations)
    expect(drawings.find(({ call }) => call === 'fillRect')?.color).toBe(WATER_COLOR)
  })

  it('counts a tile of the open sea as received, and every altitude as missing when no tile has one', async () => {
    let served = 0
    serve({ elevations: () => (served++ === 0 ? respond.elevations() : new Response(null, { status: 404 })) })
    const shore = await renderer.renderBasemap([ACROSS_TILES], 'relief', options())
    expect(served).toBeGreaterThan(1)
    expect(shore?.ok && shore.value.missingTiles).toBe(0)

    serve({ elevations: () => new Response(null, { status: 404 }) })
    fetchMock.mockClear()
    const sea = await renderer.renderBasemap([frame(-150, -40, 2000)], 'relief', options())
    expect(sea?.ok && sea.value.missingTiles).toBe(requests(url => !isWater(url)))
  })

  it('fails when the altitudes and the water are both missing', async () => {
    serve({ elevations: () => new Response(null, { status: 503 }), water: () => new Response(null, { status: 503 }) })
    const result = await renderer.renderBasemap([frame(2, 48, 2000)], 'relief', options())
    expect(!result?.ok && result?.error.code).toBe('BASEMAP_TILES_FAILED')
  })

  it('gives the projection its own clip back while it waits, and at the end', async () => {
    const clip: ProjectionFrame['extent'] = [[4.5, 4.5], [40.5, 20.5]]
    const projection = geoMercator().scale(2000).center([2, 48]).translate([32, 16]).clipExtent(clip)
    expect(await clipsDuring({ code: 'X', projection, extent: clip }, 'relief', options())).toEqual([JSON.stringify(clip)])
  })
})

// A tile whose water fills the grid and its margin of 64 units
function oceanTile(): Uint8Array<ArrayBuffer> {
  const signed = (value: number) => (value << 1) ^ (value >> 31)
  const writer = new PbfWriter()
  writer.writeMessage(3, (_, layer) => {
    layer.writeStringField(1, 'water')
    layer.writeMessage(2, (__, feature) => {
      feature.writeVarintField(3, 3)
      feature.writePackedVarint(4, [9, signed(-64), signed(-64), 26, signed(4224), 0, 0, signed(4224), signed(-4224), 0, 15])
    }, null)
    layer.writeVarintField(5, 4096)
    layer.writeVarintField(15, 2)
  }, null)
  return writer.finish() as Uint8Array<ArrayBuffer>
}

describe.each([['relief', WATER_COLOR], ['streets', VECTOR_PALETTE.water]] as const)('renderBasemap of a map of the world on %s', (source, color) => {
  it('draws the sea up to both sides of the world, along straight edges', async () => {
    fetchMock.mockImplementation(async (url: string) => (url.endsWith('/planet') ? Response.json({ tiles: ['https://water.test/{z}/{x}/{y}.pbf'] }) : url.startsWith('https://water.test/0/') ? new Response(oceanTile()) : new Response(null, { status: 404 })))
    const projection = geoMercator().fitSize([64, 64], { type: 'Sphere' })
    await renderer.renderBasemap([{ code: '*', projection, extent: [[0, 0], [64, 64]], isWorld: true }], source, { ...options(), height: 64 })
    const { path } = drawings.find(drawing => drawing.call === 'fill' && drawing.color === color)!
    // North of the last tiles, the relief also draws the Arctic Ocean
    const sides = path.filter(([, y]) => y > 1 && y < 63).map(([x]) => x)
    expect(Math.min(...sides)).toBeCloseTo(0, 1)
    expect(Math.max(...sides)).toBeCloseTo(64, 1)
    expect(sides.every(x => Math.min(x, 64 - x) < 0.2)).toBe(true)
  })
})

describe('cachedBasemap', () => {
  const FINGERPRINT = 'relief-abc123'
  // The index of the cached images, then each image, by address
  const serve = (index: unknown, image: () => Response = () => new Response(new Blob(['webp']))) => fetchMock.mockImplementation(async (url: string) => (
    String(url).endsWith('/index.json') ? new Response(JSON.stringify(index)) : image()
  ))
  const requestedImages = () => fetchMock.mock.calls.filter(([url]) => String(url).endsWith('.webp'))

  it('returns the image of a fingerprint that the index lists, and reads the index once', async () => {
    serve([FINGERPRINT])
    const signal = new AbortController().signal

    expect(await renderer.cachedBasemap(FINGERPRINT, signal)).toBeInstanceOf(Blob)
    expect(await renderer.cachedBasemap(FINGERPRINT, signal)).toBeInstanceOf(Blob)

    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/index.json'))).toHaveLength(1)
    expect(String(requestedImages()[0]![0])).toMatch(/basemaps\/dev\/relief-abc123\.webp$/)
  })

  it.each([
    ['without an index', () => serve(null, () => new Response('', { status: 404 })), FINGERPRINT],
    ['for a fingerprint that the index does not list', () => serve(['relief-other']), FINGERPRINT],
    ['for a fingerprint outside its pattern, though the index lists it', () => serve(['../relief']), '../relief'],
  ])('returns null and requests no image %s', async (_, setup, fingerprint) => {
    setup()
    expect(await renderer.cachedBasemap(fingerprint, new AbortController().signal)).toBeNull()
    expect(requestedImages()).toHaveLength(0)
  })

  it('returns null when the image answers an error or does not decode', async () => {
    serve([FINGERPRINT], () => new Response('', { status: 500 }))
    expect(await renderer.cachedBasemap(FINGERPRINT, new AbortController().signal)).toBeNull()

    serve([FINGERPRINT])
    vi.stubGlobal('createImageBitmap', async () => {
      throw new DOMException('The source image could not be decoded.', 'InvalidStateError')
    })
    expect(await renderer.cachedBasemap(FINGERPRINT, new AbortController().signal)).toBeNull()
  })

  it('returns null once interrupted, and passes the signal to the request of the image', async () => {
    serve([FINGERPRINT])
    const controller = new AbortController()
    const pending = renderer.cachedBasemap(FINGERPRINT, controller.signal)
    controller.abort()

    expect(await pending).toBeNull()
    const second = new AbortController()
    await renderer.cachedBasemap(FINGERPRINT, second.signal)
    expect(requestedImages().at(-1)![1]).toMatchObject({ signal: second.signal })
  })
})

describe('openMapTiles polygons', () => {
  it('decode to areas that d3 fills, under half the sphere', () => {
    const tile = new VectorTile(new PbfReader(readFileSync('src/services/rendering/__tests__/fixtures/openmaptiles-9-320-274.pbf')))
    const polygons = ['water', 'landcover', 'landuse'].flatMap((name) => {
      const layer = tile.layers[name]
      return layer ? Array.from({ length: layer.length }, (_, i) => layer.feature(i).toGeoJSON(320, 274, 9)) : []
    }).filter(feature => feature.geometry.type.endsWith('Polygon'))
    expect(polygons.length).toBeGreaterThan(0)
    for (const polygon of polygons) {
      expect(geoArea(polygon)).toBeLessThan(2 * Math.PI)
    }
  })
})
