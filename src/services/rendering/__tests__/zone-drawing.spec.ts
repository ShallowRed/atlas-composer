import { describe, expect, it } from 'vitest'
import { placeFrameNames, renderDrawingMap } from '@/services/rendering/zone-drawing'

const WORLD: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

describe('renderDrawingMap', () => {
  const map = renderDrawingMap(WORLD, 960)

  it('draws the world in a plate carrée of half its width in height', () => {
    expect([map.width, map.height]).toEqual([960, 480])
    expect(map.outline).not.toBe('')
  })

  it('gives a box as a rectangle, and inverts a pixel to its longitude and latitude', () => {
    const rect = map.boxRect([[-180, -90], [180, 90]])

    expect(rect.x).toBeCloseTo(0)
    expect(rect.y).toBeCloseTo(0)
    expect(rect.width).toBeCloseTo(960)
    expect(rect.height).toBeCloseTo(480)
    const [lon, lat] = map.invert([480 + 5 * 960 / 360, 240 - 43.5 * 480 / 180])
    expect(lon).toBeCloseTo(5)
    expect(lat).toBeCloseTo(43.5)
  })
})

describe('placeFrameNames', () => {
  const MAP = { left: 0, top: 0, right: 960, bottom: 480 }
  const frame = (name: string, x: number, y: number, size: number) => ({ key: name, name, rect: { x, y, width: size, height: size } })

  it('writes the names of two distant frames above their top left corner', () => {
    const places = placeFrameNames([frame('Alpha', 100, 100, 40), frame('Beta', 600, 300, 10)], 1, MAP)

    expect(places.get('Alpha')).toEqual([100, 96])
    expect(places.get('Beta')).toEqual([600, 296])
  })

  it('writes the name of the smaller of two neighbor frames below it', () => {
    const places = placeFrameNames([frame('Beta', 110, 100, 10), frame('Alpha', 100, 100, 40)], 1, MAP)

    expect(places.get('Alpha')).toEqual([100, 96])
    expect(places.get('Beta')).toEqual([110, 126])
  })

  it('writes a long name left of its frame when the place above crosses the frame of a neighbor', () => {
    const place = placeFrameNames([frame('Saint-Pierre', 100, 100, 10), frame('Large', 120, 50, 100)], 1, MAP).get('Saint-Pierre')!

    expect(place[0]).toBeCloseTo(100 - 4 - 12 * 12 * 0.6)
    expect(place[1]).toBe(112)
  })

  it('places a name inside a frame that contains its own, clear of the other frames', () => {
    // A frame just above the small one takes the place above it
    const places = placeFrameNames([frame('Europe', 100, 100, 200), frame('Malta', 150, 150, 5), frame('Islet', 150, 138, 3)], 1, MAP)

    expect(places.get('Malta')).toEqual([150, 171])
  })

  // In a corner of the map, the places below and right of the small frame overlap the name of the large one
  const corner = [frame('Small', 0, 0, 2), frame('Large name', 0, 20, 100)]

  it('writes no name for a frame without a free place', () => {
    expect(placeFrameNames(corner, 1, MAP).get('Small')).toBeNull()
  })

  it('names a small frame in a corner at a stronger zoom', () => {
    expect(placeFrameNames(corner, 4, MAP).get('Small')).toEqual([0, 6])
  })

  it('writes a name below its frame when a control covers the place above it, and no name under controls on each side', () => {
    const above = { left: 90, top: 80, right: 200, bottom: 99 }

    expect(placeFrameNames([frame('Alpha', 100, 100, 40)], 1, MAP, [above]).get('Alpha')).toEqual([100, 156])
    expect(placeFrameNames([frame('Alpha', 100, 100, 40)], 1, MAP, [{ left: 0, top: 0, right: 300, bottom: 300 }]).get('Alpha')).toBeNull()
  })

  it('writes a name in the part of the map in view', () => {
    const inView = { left: 50, top: 90, right: 500, bottom: 300 }

    expect(placeFrameNames([frame('Alpha', 100, 100, 40)], 1, inView).get('Alpha')).toEqual([100, 156])
  })

  it('names frames of the same size in the order of their names, whatever the order given', () => {
    const frames = [frame('Beta', 100, 100, 10), frame('Alpha', 100, 100, 10)]

    expect(placeFrameNames(frames, 1, MAP)).toEqual(placeFrameNames([...frames].reverse(), 1, MAP))
    expect(placeFrameNames(frames, 1, MAP).get('Alpha')).toEqual([100, 96])
  })

  it('omits a name when every candidate overlaps a neighboring frame, and places it at a stronger zoom', () => {
    // Mirrors Wallis-et-Futuna near the left edge of the world next to French Polynesia
    const frames = [
      { key: 'WF', name: 'Wallis-et-Futuna', rect: { x: 4.8, y: 275.2, width: 5.6, height: 3.2 } },
      { key: 'PF', name: 'Polynésie française', rect: { x: 69.3, y: 258.7, width: 53.3, height: 56 } },
    ]

    expect(placeFrameNames(frames, 1, MAP).get('WF')).toBeNull()
    expect(placeFrameNames(frames, 2, MAP).get('WF')).not.toBeNull()
  })
})
