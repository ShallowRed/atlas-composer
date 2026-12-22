import { encode } from 'fast-png'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const URL_OF_TILE = 'https://tiles.test/0/0/0.png'
let elevationTile: typeof import('@/services/rendering/elevation-tiles')['elevationTile']
let fetchMock: ReturnType<typeof vi.fn>

beforeEach(async () => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  // A fresh module for each test: the tile cache lives in the module
  vi.resetModules()
  ;({ elevationTile } = await import('@/services/rendering/elevation-tiles'))
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('elevationTile', () => {
  it('reads the altitudes of a tile, and requests it once', async () => {
    const png = encode({ width: 2, height: 1, data: new Uint8Array([128, 0, 0, 162, 144, 0]), channels: 3 })
    fetchMock.mockImplementation(async () => new Response(png as BodyInit))

    expect([...(await elevationTile(URL_OF_TILE))!]).toEqual([0, 8848])
    await elevationTile(URL_OF_TILE)
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it.each([
    ['an error of the service', () => new Response(null, { status: 503 })],
    ['a body that is not a PNG', () => new Response('tile')],
  ])('counts %s as a missing tile, and requests it again', async (_, response) => {
    fetchMock.mockImplementation(async () => response())
    expect(await elevationTile(URL_OF_TILE)).toBeNull()
    expect(await elevationTile(URL_OF_TILE)).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
