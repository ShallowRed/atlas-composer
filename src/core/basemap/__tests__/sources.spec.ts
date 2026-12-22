import { describe, expect, it } from 'vitest'
import { BASEMAP_SOURCE_DEFINITIONS, sourceAddresses, tileUrl } from '@/core/basemap'

describe('basemap sources', () => {
  it.each(Object.entries(BASEMAP_SOURCE_DEFINITIONS))('%s is served over https with its attribution', (_id, source) => {
    const url = source.kind === 'raster' ? source.tiles : source.tileJson
    expect(url.startsWith('https://')).toBe(true)
    if (source.kind === 'raster') {
      expect(url).toContain('{z}')
      expect(url).toContain('{x}')
      expect(url).toContain('{y}')
    }
    expect(source.attribution.length).toBeGreaterThan(0)
  })

  // A prefix without its last slash would admit another host whose name starts with this one
  it.each(Object.entries(BASEMAP_SOURCE_DEFINITIONS))('%s gives addresses that end with a slash and start its requests', (_id, source) => {
    const addresses = sourceAddresses(source)
    expect(addresses.every(address => address.endsWith('/'))).toBe(true)
    expect(addresses.some(address => (source.kind === 'raster' ? tileUrl(source.tiles, 3, 1, 2) : source.tileJson).startsWith(address))).toBe(true)
  })

  it('draws the relief with the water of a vector source, on the same grid of tiles, with its address and its attribution', () => {
    const { relief } = BASEMAP_SOURCE_DEFINITIONS
    const water = BASEMAP_SOURCE_DEFINITIONS[relief.water]
    expect(water.kind).toBe('vector')
    expect(water.tileSize).toBe(relief.tileSize)
    expect(sourceAddresses(relief)).toEqual(expect.arrayContaining(sourceAddresses(water)))
    expect(relief.attribution).toContain(water.attribution)
  })
})
