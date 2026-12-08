import type { GeoBounds } from '@atlas-composer/specification'
import { geoEquirectangular, geoGraticule10, geoPath } from 'd3-geo'

type Point = [number, number]

interface Rect { x: number, y: number, width: number, height: number }

// The world in a plate carrée, where a box of longitudes and latitudes is a rectangle of the screen
export interface DrawingMap {
  width: number
  height: number
  land: string
  graticule: string
  outline: string
  // The longitude and latitude under a pixel of the map before the zoom
  invert: (point: Point) => Point
  boxRect: (box: GeoBounds) => Rect
}

export function renderDrawingMap(world: GeoJSON.FeatureCollection, width: number): DrawingMap {
  const height = width / 2
  const projection = geoEquirectangular().scale(width / (2 * Math.PI)).translate([width / 2, height / 2])
  const path = geoPath(projection)
  return {
    width,
    height,
    land: path(world) ?? '',
    graticule: path(geoGraticule10()) ?? '',
    outline: path({ type: 'Sphere' }) ?? '',
    invert: point => projection.invert!(point) as Point,
    boxRect: ([[west, south], [east, north]]) => {
      const [x0, y0] = projection([west, north]) as Point
      const [x1, y1] = projection([east, south]) as Point
      return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
    },
  }
}

// Sizes of a name in pixels of the screen, which a zoom of k divides in units of the map
export const NAME_FONT_SIZE = 12
const NAME_GAP = 4
const NAME_MARGIN = 2
// Width of a character over the size of the font, an estimate for a sans-serif font
const CHAR_WIDTH_RATIO = 0.6

export interface NamedFrame {
  key: string
  name: string
  rect: Rect
}

// The baseline of the name of each frame, null where no place is free. The larger frames are named
// first, at the first place that stays in the map and keeps clear of the names already placed: above
// the top left corner, below the bottom left corner, right of the frame, left of the frame. A place
// that also keeps clear of the other frames comes first; a frame that contains the named one is no
// obstacle to it.
export function placeFrameNames(
  frames: NamedFrame[],
  k: number,
  map: { width: number, height: number },
): Map<string, Point | null> {
  const fontSize = NAME_FONT_SIZE / k
  const gap = NAME_GAP / k
  const margin = NAME_MARGIN / k
  const placed: Rect[] = []
  const places = new Map<string, Point | null>()

  const area = ({ rect }: NamedFrame) => rect.width * rect.height
  const order = [...frames].sort((a, b) => area(b) - area(a) || a.name.localeCompare(b.name) || a.key.localeCompare(b.key))

  for (const { key, name, rect } of order) {
    const width = name.length * fontSize * CHAR_WIDTH_RATIO
    const boxes = ([
      [rect.x, rect.y - gap],
      [rect.x, rect.y + rect.height + gap + fontSize],
      [rect.x + rect.width + gap, rect.y + fontSize],
      [rect.x - gap - width, rect.y + fontSize],
    ] as Point[])
      .map(([x, y]) => ({ x, y: y - fontSize, width, height: fontSize }))
      .filter(box => box.x >= 0 && box.y >= 0 && box.x + box.width <= map.width && box.y + box.height <= map.height
        && placed.every(other => !overlaps(box, other, margin)))
    const obstacles = frames.filter(other => other.key !== key && !contains(other.rect, rect)).map(other => other.rect)
    const free = boxes.find(box => obstacles.every(other => !overlaps(box, other, margin))) ?? boxes[0]
    if (free) {
      placed.push(free)
    }
    places.set(key, free ? [free.x, free.y + fontSize] : null)
  }
  return places
}

function overlaps(a: Rect, b: Rect, margin: number): boolean {
  return a.x < b.x + b.width + margin && b.x < a.x + a.width + margin
    && a.y < b.y + b.height + margin && b.y < a.y + a.height + margin
}

function contains(outer: Rect, inner: Rect): boolean {
  return outer.x <= inner.x && outer.y <= inner.y
    && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height
}
