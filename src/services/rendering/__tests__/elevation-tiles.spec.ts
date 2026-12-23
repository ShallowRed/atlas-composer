import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tileOf } from '@/core/basemap'

const SIZE = 4
const SOURCE = { tiles: 'https://tiles.test/{z}/{x}/{y}.webp', tileSize: SIZE }
// The bytes of an altitude of 8848 meters, by format of the frame
const EVEREST = { RGBA: [162, 144, 0, 255], RGBX: [162, 144, 0, 255], BGRA: [0, 144, 162, 255], BGRX: [0, 144, 162, 255] }

let elevationTile: typeof import('@/services/rendering/elevation-tiles')['elevationTile']
let fetchMock: ReturnType<typeof vi.fn>

// happy-dom decodes no image: a frame of one format, whose pixels come from a function of their row
function stubFrame(format: string | null, pixelOf: (row: number) => number[], size = SIZE) {
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: size, height: size, close() {} })))
  vi.stubGlobal('VideoFrame', class {
    format = format
    allocationSize = () => size * size * 4
    copyTo = async (bytes: Uint8Array) => {
      for (let pixel = 0; pixel < size * size; pixel++) {
        bytes.set(pixelOf(Math.floor(pixel / size)), pixel * 4)
      }
    }

    close() {}
  })
}

beforeEach(async () => {
  fetchMock = vi.fn(async () => new Response(new Blob(['tile'])))
  vi.stubGlobal('fetch', fetchMock)
  // A fresh module for each test: the tile cache lives in the module
  vi.resetModules()
  ;({ elevationTile } = await import('@/services/rendering/elevation-tiles'))
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('elevationTile', () => {
  it.each(Object.entries(EVEREST))('reads the altitudes in a frame of the format %s, and requests the tile once', async (format, pixel) => {
    stubFrame(format, () => pixel)
    const tile = await elevationTile(SOURCE, 3, 1, 2)
    expect(tile?.found).toBe(true)
    expect(new Set(tile?.elevations)).toEqual(new Set([8848]))
    // A conversion of the colors would change the altitudes
    expect(createImageBitmap).toHaveBeenCalledWith(expect.anything(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
    await elevationTile(SOURCE, 3, 1, 2)
    expect(fetchMock.mock.calls).toEqual([['https://tiles.test/3/1/2.webp']])
  })

  it('gives the sea level where the service has no tile, and requests it once, even after more tiles than the cache holds', async () => {
    const size = 2048
    vi.stubGlobal('createImageBitmap', async () => ({ width: size, height: size, close() {} }))
    vi.stubGlobal('VideoFrame', class {
      format = 'RGBA'
      allocationSize = () => size * size * 4
      copyTo = async () => {}
      close() {}
    })
    fetchMock.mockImplementation(async (url: string) => (url.endsWith('/3/0/0.webp') ? new Response(null, { status: 404 }) : new Response(new Blob(['tile']))))
    const source = { ...SOURCE, tileSize: size }
    const sea = await elevationTile(source, 3, 0, 0)
    expect(sea?.found).toBe(false)
    expect(sea?.elevations.length).toBe(size * size)
    expect(sea?.elevations.every(elevation => elevation === 0)).toBe(true)
    // Each of these tiles weighs 16 MiB, half of the cache
    for (const x of [1, 2, 3]) {
      await elevationTile(source, 3, x, 0)
    }
    await elevationTile(source, 3, 0, 0)
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/3/0/0.webp'))).toHaveLength(1)
  })

  it.each([
    ['an error of the service', () => {
      stubFrame('RGBA', () => EVEREST.RGBA)
      fetchMock.mockImplementation(async () => new Response(null, { status: 503 }))
    }],
    ['a network failure', () => {
      stubFrame('RGBA', () => EVEREST.RGBA)
      fetchMock.mockRejectedValue(new TypeError('network'))
    }],
    ['a body that is not an image', () => {
      stubFrame('RGBA', () => EVEREST.RGBA)
      vi.stubGlobal('createImageBitmap', async () => {
        throw new DOMException('The source image could not be decoded.', 'InvalidStateError')
      })
    }],
    ['a format that the module does not read', () => stubFrame('I420', () => EVEREST.RGBA)],
    ['an image of another size', () => stubFrame('RGBA', () => EVEREST.RGBA, SIZE * 2)],
  ])('counts %s as a missing tile, and requests it again', async (_, setup) => {
    setup()
    expect(await elevationTile(SOURCE, 3, 1, 2)).toBeNull()
    expect(await elevationTile(SOURCE, 3, 1, 2)).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('counts every tile as missing without VideoFrame, and requests none', async () => {
    vi.stubGlobal('VideoFrame', undefined)
    Reflect.deleteProperty(globalThis, 'VideoFrame')
    expect(await elevationTile(SOURCE, 3, 1, 2)).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('repeats the last row of Mapterhorn south of 85 degrees', async () => {
    // At this zoom, the limit falls inside the last tile
    const zoom = 5
    const y = 2 ** zoom - 1
    const size = 64
    const rows = Math.floor((tileOf([0, -85], zoom)[1] - y) * size)
    expect(rows).toBeGreaterThan(0)
    expect(rows).toBeLessThan(size)
    stubFrame('RGBA', row => (row < rows ? [128, row, 0, 255] : [128, 0, 0, 255]), size)
    const { elevations } = (await elevationTile({ ...SOURCE, tileSize: size }, zoom, 0, y))!
    expect(Array.from({ length: size }, (_, row) => elevations[row * size])).toEqual(Array.from({ length: size }, (_, row) => Math.min(row, rows - 1)))
  })
})
