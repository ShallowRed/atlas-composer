import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { Earthquake } from '@/core/examples'
import { describe, expect, it } from 'vitest'
import { readCompositionDemoInput as demoInput, readAtlasContours, withEmptyFrame } from '@/__tests__/test-utils'
import { renderCompositionDemo } from '@/services/rendering/composition-demo'

const earthquake = (longitude: number, latitude: number): Earthquake => ({ longitude, latitude, magnitude: 4, label: `${longitude}, ${latitude}`, time: 0 })

function firstVertex(geometry: GeoJSON.Geometry): [number, number] {
  if (geometry.type === 'Polygon') {
    return geometry.coordinates[0]![0] as [number, number]
  }
  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates[0]![0]![0] as [number, number]
  }
  throw new Error(`No polygon: ${geometry.type}`)
}

function firstPoint(path: string): [number, number] {
  const [x, y] = path.match(/^M([\d.e-]+),([\d.e-]+)/)!.slice(1).map(Number)
  return [x!, y!]
}

describe('renderCompositionDemo', () => {
  it('keeps the places of the countries of the contours only', () => {
    const labels = (presetId: string) => new Set(renderCompositionDemo(demoInput(presetId), []).marks.map(({ label }) => label))
    const norway = labels('norway-equal')
    const swedishAndFinnish = demoInput('norway-equal').places.filter(place => place[5] === 'SWE' || place[5] === 'FIN').map(place => place[3])

    expect(swedishAndFinnish.filter(name => norway.has(name))).toEqual([])
    expect(norway).toContain('Tromsø')
    expect(norway).toContain('Longyearbyen')
    expect(labels('portugal-adjusted')).toContain('Lisbon')
    expect(renderCompositionDemo(demoInput('france-departments-equal'), []).marks.find(({ label }) => label === 'Fort-de-France')?.territory).toBe('FR-MQ')
  })

  it('leaves out the places of the country of a territory that the preset does not draw', () => {
    const input = demoInput('japan-adjusted')
    const dokdo: GeoJSON.Polygon = { type: 'Polygon', coordinates: [[[131.86, 37.24], [131.87, 37.25], [131.88, 37.24], [131.86, 37.24]]] }
    input.territories = { ...input.territories, features: [...input.territories.features, { type: 'Feature', properties: { id: '410-DOK', code: 'JP-DOK', iso: 'KOR' }, geometry: dokdo }] }
    const labels = renderCompositionDemo(input, []).marks.map(({ label }) => label)

    expect(labels).toContain('Tokyo')
    expect(labels).not.toContain('Busan')
  })

  it('draws each vertex of a territory at its raw position, then at its place through the sub-projection of its code', () => {
    const input = demoInput('japan-adjusted')
    const demo = renderCompositionDemo(input, [])
    const projectionOf = new Map(demo.frames.map(({ code, projection }) => [code, projection]))
    const shapes = demo.territoriesAt(1)

    expect(shapes.map(({ code }) => code)).not.toContain('JP-OGA')
    expect(shapes.map(({ code }) => code).sort()).toEqual(['JP-01', 'JP-MAIN', 'JP-RYU'])
    for (const { code, path } of shapes) {
      const contour = input.territories.features.find(({ properties }) => properties.code === code)!
      const [x, y] = projectionOf.get(code)!(firstVertex(contour.geometry))!
      const [px, py] = firstPoint(path)
      expect(px).toBeCloseTo(x, 2)
      expect(py).toBeCloseTo(y, 2)
    }
  })

  it('draws a vertex halfway at half progress', () => {
    const demo = renderCompositionDemo(demoInput('japan-adjusted'), [])
    const [x0, y0] = firstPoint(demo.territoriesAt(0)[0]!.path)
    const [x1, y1] = firstPoint(demo.territoriesAt(1)[0]!.path)
    const [xh, yh] = firstPoint(demo.territoriesAt(0.5)[0]!.path)

    expect(xh).toBeCloseTo((x0 + x1) / 2, 2)
    expect(yh).toBeCloseTo((y0 + y1) / 2, 2)
  })

  it('draws each mark in the frame of its territory, through the sub-projection of that territory', () => {
    // Matsumae, in Hokkaidō, south of 41.6° N: inside the bounds of JP-MAIN, inside the contour of JP-01
    const matsumae = earthquake(140.11, 41.43)
    // Chichi-jima, in the Ogasawara Islands, which japan-adjusted leaves out
    const chichijima = earthquake(142.19, 27.07)
    const demo = renderCompositionDemo(demoInput('japan-adjusted'), [matsumae, chichijima])
    const frameOf = new Map(demo.frames.map(frame => [frame.code, frame]))

    expect(demo.marks.length).toBeGreaterThan(50)
    for (const mark of demo.marks) {
      const { extent: [[x0, y0], [x1, y1]] } = frameOf.get(mark.territory)!
      const [x, y] = mark.composite
      expect(x >= x0 && x <= x1 && y >= y0 && y <= y1).toBe(true)
    }
    const inHokkaido = demo.marks.find(({ label }) => label === matsumae.label)!
    expect(inHokkaido.territory).toBe('JP-01')
    expect(inHokkaido.composite).toEqual(frameOf.get('JP-01')!.projection([matsumae.longitude, matsumae.latitude]))
    expect(demo.marks.find(({ label }) => label === chichijima.label)).toBeUndefined()
    expect(demo.marks.some(({ territory }) => territory === 'JP-OGA')).toBe(false)
  })

  it('leaves out a mark whose composite position is outside the frame of its territory', () => {
    const input = demoInput('japan-adjusted')
    expect(renderCompositionDemo(input, []).marks.find(({ label }) => label === 'Naha')?.territory).toBe('JP-RYU')
    const config = input.config as CompositeProjectionConfig & { territories: Array<{ code: string, layout: { pixelClipExtent?: number[] } }> }
    // A frame of JP-RYU in the corner of its rectangle, away from Naha
    config.territories.find(({ code }) => code === 'JP-RYU')!.layout.pixelClipExtent = [100, 230, 112, 245]

    const demo = renderCompositionDemo(input, [])

    expect(demo.marks.find(({ label }) => label === 'Naha')).toBeUndefined()
  })

  it('filters europe-adjusted-west contours through zone ZZ-1 bounds and keeps cities in continental countries and insets', () => {
    const demo = renderCompositionDemo(demoInput('europe-adjusted-west'), [])
    const drawnCodes = demo.drawnContours.map(({ properties }) => properties.code)
    const zoneCodes = [...demo.frameByContour.entries()].filter(([, frameCodes]) => frameCodes.includes('ZZ-1')).map(([code]) => code)
    const insetCodes = [...demo.frameByContour.entries()].filter(([, frameCodes]) => !frameCodes.includes('ZZ-1')).map(([code]) => code)

    expect(drawnCodes).toHaveLength(47)
    expect(zoneCodes).toHaveLength(38)
    expect(insetCodes).toHaveLength(9)
    expect(drawnCodes).not.toContain('FR-PF')
    expect(demo.marks.find(({ label }) => label === 'Paris')?.territory).toBe('FR')
    expect(demo.marks.find(({ label }) => label === 'Valletta')?.territory).toBe('MT')
    expect(demo.marks.find(({ label }) => label === 'Pristina')?.territory).toBe('XK')
    expect(demo.antimeridianPath).toBe('')
  })

  it('gives a place outside the contours the territory of its country', () => {
    // The site serves the contours of europe at 10m, where Nicosia is in the buffer zone and Melilla has no contour
    const { marks } = renderCompositionDemo({ ...demoInput('europe-adjusted-west'), territories: readAtlasContours('europe', '10m') }, [])
    const territoryOfPlace = (name: string) => marks.find(({ label }) => label === name)?.territory

    expect(territoryOfPlace('Nicosia')).toBe('CY')
    expect(territoryOfPlace('Kyrenia')).toBe('CY-N')
    expect(territoryOfPlace('Famagusta')).toBe('CY-N')
    expect(territoryOfPlace('Melilla')).toBe('ES')
  })

  it('keeps cities visible in shared frames on south-west-indian-ocean-adjusted and deduplicates framesPath', () => {
    const demo = renderCompositionDemo(demoInput('south-west-indian-ocean-adjusted'), [])
    const moroni = demo.marks.find(({ label }) => label === 'Moroni')
    const portLouis = demo.marks.find(({ label }) => label === 'Port Louis')

    expect(moroni?.territory).toBe('KM')
    expect(portLouis?.territory).toBe('MU')
    // Their country code is the one of France, which the preset does not draw
    expect(demo.marks.find(({ label }) => label === 'St.-Denis')?.territory).toBe('FR-RE')
    expect(demo.marks.find(({ label }) => label === 'Dzaoudzi')?.territory).toBe('FR-YT')
    expect(demo.framesPath.match(/M/g)).toHaveLength(4)
  })

  it('keeps the raw projection coherent across the antimeridian and draws the 180 meridian on fiji-adjusted', () => {
    const fiji = renderCompositionDemo(demoInput('fiji-adjusted'), [])
    const nz = renderCompositionDemo(demoInput('new-zealand-adjusted'), [])

    expect(fiji.antimeridianPath.length).toBeGreaterThan(0)
    expect(fiji.marks.find(({ label }) => label === 'Suva')?.territory).toBe('FJ-MAIN')

    const rawFiji = fiji.territoriesAt(0).find(({ code }) => code === 'FJ-MAIN')!.path
    const xs = rawFiji.match(/-?\d+(?:\.\d+)?/g)!.map(Number).filter((_, index) => index % 2 === 0)
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(fiji.width * 0.8)

    expect(nz.marks.find(({ label }) => label === 'Wellington')?.territory).toBe('NZ-MAIN')
  })

  it('clamps frames to the canvas on portugal-adjusted and drops an empty frame', () => {
    const portugal = renderCompositionDemo(demoInput('portugal-adjusted'), [])
    for (const { extent: [[x0, y0], [x1, y1]] } of portugal.frames) {
      expect(x0).toBeGreaterThanOrEqual(0)
      expect(y0).toBeGreaterThanOrEqual(0)
      expect(x1).toBeLessThanOrEqual(portugal.width)
      expect(y1).toBeLessThanOrEqual(portugal.height)
    }
    const coords = portugal.framesPath.match(/-?\d+(?:\.\d+)?/g)!.map(Number)
    expect(Math.min(...coords)).toBeGreaterThanOrEqual(0)

    const france = demoInput('france-inhabited-equal')
    const franceWithEmptyFrame = renderCompositionDemo({ ...france, config: withEmptyFrame(france.config) }, [])
    expect(franceWithEmptyFrame.frames.map(({ code }) => code)).not.toContain('FR-TF')
    expect(franceWithEmptyFrame.drawnContours.map(({ properties }) => properties.code)).not.toContain('FR-TF')
  })

  it('draws territories in both zoomed insets and the host zone on pacific-adjusted, clipping paths to their frames', () => {
    const demo = renderCompositionDemo(demoInput('pacific-adjusted'), [])
    const frameOf = (code: string) => {
      const frame = demo.frames.find(candidate => candidate.code === code)
      if (!frame) {
        throw new Error(`Missing frame ${code}`)
      }
      return frame
    }

    expect(demo.frameByContour.get('FR-PF')).toEqual(['ZZ-17', 'ZZ-1'])
    expect(demo.frameByContour.get('TO')).toEqual(['ZZ-14', 'ZZ-1'])
    expect(demo.antimeridianPath.length).toBeGreaterThan(0)

    const shapes = demo.territoriesAt(1)
    const frPfPath = shapes.find(({ code }) => code === 'FR-PF')?.path ?? ''
    const coords = [...frPfPath.matchAll(/[ML]([\d.e-]+),([\d.e-]+)/g)].map(match => [Number(match[1]), Number(match[2])] as const)
    const [[ix0, iy0], [ix1, iy1]] = frameOf('ZZ-17').extent
    const [[oz0, oy0], [oz1, oy1]] = frameOf('ZZ-1').extent
    const inInset = coords.some(([x, y]) => x >= ix0 && x <= ix1 && y >= iy0 && y <= iy1)
    const inOcean = coords.some(([x, y]) => x >= oz0 && x <= oz1 && y >= oy0 && y <= oy1)
    expect(inInset).toBe(true)
    expect(inOcean).toBe(true)
    expect(coords.every(([x, y]) => x >= -0.5 && y >= -0.5 && x <= demo.width + 0.5 && y <= demo.height + 0.5)).toBe(true)

    const [x0, y0] = firstPoint(demo.territoriesAt(0).find(({ code }) => code === 'FR-PF')?.path ?? '')
    const [xh, yh] = firstPoint(demo.territoriesAt(0.5).find(({ code }) => code === 'FR-PF')?.path ?? '')
    const [x1, y1] = firstPoint(frPfPath)
    expect(xh).toBeCloseTo((x0 + x1) / 2, 2)
    expect(yh).toBeCloseTo((y0 + y1) / 2, 2)

    const papeete = demo.marks.find(({ label }) => label === 'Papeete')
    const neiafu = demo.marks.find(({ label }) => label === 'Neiafu')
    const nukualofa = demo.marks.find(({ label }) => label === 'Nuku\'alofa')
    expect(papeete?.territory).toBe('FR-PF')
    expect(papeete?.composite).toEqual(frameOf('ZZ-17').projection([-149.567, -17.533]))
    expect(nukualofa?.territory).toBe('TO')
    expect(neiafu?.territory).toBe('TO')
    expect(neiafu && neiafu.composite[0] >= oz0 && neiafu.composite[0] <= oz1 && neiafu.composite[1] >= oy0 && neiafu.composite[1] <= oy1).toBe(true)
  })

  it('keeps island inset cities visible above the continental zone on africa-adjusted and draws kiribati, equatorial guinea and japan-inhabited-equal', () => {
    const africa = renderCompositionDemo(demoInput('africa-adjusted'), [])
    const africaMark = (name: string) => africa.marks.find(({ label }) => label === name)
    expect(africaMark('Praia')?.territory).toBe('CV')
    expect(africaMark('São Tomé')?.territory).toBe('ST')
    expect(africaMark('Victoria')?.territory).toBe('SC')
    expect(africaMark('Moroni')?.territory).toBe('KM')
    expect(africaMark('Port Louis')?.territory).toBe('MU')
    expect(africaMark('Cairo')?.territory).toBe('EG')

    const kiribati = renderCompositionDemo(demoInput('kiribati-adjusted'), [])
    expect(kiribati.marks.find(({ label }) => label === 'Tarawa')?.territory).toBe('KI-G')

    const gq = renderCompositionDemo(demoInput('equatorial-guinea-adjusted'), [])
    expect(gq.marks.find(({ label }) => label === 'Bata')?.territory).toBe('GQ-MAIN')
    expect(gq.marks.find(({ label }) => label === 'Malabo')?.territory).toBe('GQ-BI')

    const japan = renderCompositionDemo(demoInput('japan-inhabited-equal'), [])
    expect(japan.territoriesAt(1).map(({ code }) => code).sort()).toEqual(['JP-01', 'JP-MAIN', 'JP-OGA', 'JP-RYU'])
    expect(japan.marks.find(({ label }) => label === 'Tokyo')?.territory).toBe('JP-MAIN')
    expect(japan.marks.find(({ label }) => label === 'Sapporo')?.territory).toBe('JP-01')
    expect(japan.marks.find(({ label }) => label === 'Naha')?.territory).toBe('JP-RYU')
  })
})
