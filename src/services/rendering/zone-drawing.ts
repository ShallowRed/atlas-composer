import type { GeoBounds } from '@atlas-composer/specification'
import type { CanvasRect } from '@/core/positioning'
import { geoEquirectangular, geoGraticule10, geoPath } from 'd3-geo'
import { rectsOverlap } from '@/core/positioning'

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

const rectOf = ({ x, y, width, height }: Rect): CanvasRect => ({ left: x, top: y, right: x + width, bottom: y + height })

// The baseline of the name of each frame, null where no place is free. The larger frames are named
// first, at the first place that stays in the area, the part of the map in view, and keeps clear of the
// controls that cover it and of the names already placed: above the top left corner, below the bottom
// left corner, right of the frame, left of the frame. A place that also keeps clear of the other frames
// comes first; a frame that contains the named one is no obstacle to it.
export function placeFrameNames(
  frames: NamedFrame[],
  k: number,
  area: CanvasRect,
  controls: CanvasRect[] = [],
): Map<string, Point | null> {
  const fontSize = NAME_FONT_SIZE / k
  const gap = NAME_GAP / k
  const margin = NAME_MARGIN / k
  const taken = [...controls]
  const places = new Map<string, Point | null>()

  const surface = ({ rect }: NamedFrame) => rect.width * rect.height
  const order = [...frames].sort((a, b) => surface(b) - surface(a) || a.name.localeCompare(b.name) || a.key.localeCompare(b.key))

  for (const { key, name, rect } of order) {
    const width = name.length * fontSize * CHAR_WIDTH_RATIO
    const boxes = ([
      [rect.x, rect.y - gap],
      [rect.x, rect.y + rect.height + gap + fontSize],
      [rect.x + rect.width + gap, rect.y + fontSize],
      [rect.x - gap - width, rect.y + fontSize],
    ] as Point[])
      .map(([x, y]) => rectOf({ x, y: y - fontSize, width, height: fontSize }))
      .filter(box => contains(area, box) && !taken.some(other => rectsOverlap(box, other, margin)))
    const own = rectOf(rect)
    const obstacles = frames.filter(other => other.key !== key).map(other => rectOf(other.rect)).filter(other => !contains(other, own))
    const free = boxes.find(box => !obstacles.some(other => rectsOverlap(box, other, margin))) ?? boxes[0]
    if (free) {
      taken.push(free)
    }
    places.set(key, free ? [free.left, free.bottom] : null)
  }
  return places
}

function contains(outer: CanvasRect, inner: CanvasRect): boolean {
  return outer.left <= inner.left && outer.top <= inner.top && inner.right <= outer.right && inner.bottom <= outer.bottom
}
