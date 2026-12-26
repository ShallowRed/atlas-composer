import type { CompositeView } from '@/services/projection/composite-projection'
import type { TerritoryCode } from '@/types/branded'
import { geoConicConformal, geoMercator } from 'd3-geo'
import { describe, expect, it } from 'vitest'
import { FrameLabelService } from '@/services/rendering/frame-label-service'

type Bounds = [[number, number], [number, number]]

const CANVAS = { width: 960, height: 500 }
const PROJECTION_NAMES: Record<string, string> = { A: 'Mercator', B: 'Mercator', C: 'Lambert', D: 'Equirectangular (Plate Carrée)' }

// Each entry with its frame and a scale; the entries follow the order of the drawing
function labelsOf(entries: { code: string, bounds: Bounds, scale?: number, name?: string }[], showFrameLabels = true) {
  const composite = {
    getCompositionBorders: () => entries.map(({ code, bounds }) => ({ territoryCode: code, bounds, point: [0, 0] })),
    getAllSubProjectionData: () => entries.map(({ code, bounds: [[x0, y0], [x1, y1]], scale = 1000 }) => ({
      territoryCode: code as TerritoryCode,
      projection: (code === 'C' ? geoConicConformal() : geoMercator()).scale(scale).translate([(x0 + x1) / 2, (y0 + y1) / 2]),
      scale,
    })),
  } as unknown as CompositeView
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  FrameLabelService.applyFrameLabels(svg, {
    showFrameLabels,
    canvas: CANVAS,
    customComposite: composite,
    nameOf: code => entries.find(entry => entry.code === code)?.name ?? `Name ${code}`,
    projectionNameOf: code => PROJECTION_NAMES[code]!,
    formatKilometers: kilometers => `${kilometers} km`,
  })
  return [...svg.querySelectorAll('.frame-label')].map(label => ({
    texts: [...label.querySelectorAll('text')].map(text => text.textContent),
    // Without a layout, the service estimates the width of a text
    boxes: [...label.querySelectorAll('text')].map((text) => {
      const [x, y, size] = ['x', 'y', 'font-size'].map(name => Number(text.getAttribute(name))) as [number, number, number]
      return { left: x, top: y - size, right: x + text.textContent.length * size * 0.6, bottom: y }
    }),
    bar: label.querySelector('.scale-bar')?.getAttribute('d') ?? null,
    font: label.closest('.frame-labels')?.getAttribute('font-family'),
  }))
}

describe('labels of the frames', () => {
  it('writes the name, the projection and a bar at the scale of the frame', () => {
    const [label] = labelsOf([{ code: 'A', bounds: [[100, 100], [500, 400]] }])

    expect(label!.texts).toEqual(['Name A', 'Mercator', '500 km'])
    // At the equator, a unit of the canvas is 6371 / 1000 km
    expect(Number(label!.bar!.match(/h([\d.]+)/)![1])).toBeCloseTo(500 / 6.371, 1)
  })

  it('names a font that an exported image can use without the site', () => {
    expect(labelsOf([{ code: 'A', bounds: [[100, 100], [500, 400]] }])[0]!.font).toBe('system-ui, sans-serif')
  })

  it('writes nothing when the setting is off', () => {
    expect(labelsOf([{ code: 'A', bounds: [[100, 100], [500, 400]] }], false)).toEqual([])
  })

  it.each<[string, Bounds, string[][]]>([
    ['the projection', [[0, 0], [120, 80]], [['Name A', '200 km']]],
    ['the projection and the bar', [[0, 0], [120, 50]], [['Name A']]],
    ['its label', [[0, 0], [120, 20]], []],
    ['its label, too wide for the name', [[0, 0], [30, 200]], []],
  ])('loses %s when the frame is too small', (_part, bounds, texts) => {
    expect(labelsOf([{ code: 'A', bounds }]).map(label => label.texts)).toEqual(texts)
  })

  it('cuts a long name in two lines after a space or a hyphen', () => {
    expect(labelsOf([{ code: 'A', bounds: [[0, 0], [120, 80]], name: 'Saint-Pierre-et-Miquelon' }])[0]!.texts).toEqual(['Saint-Pierre-et-', 'Miquelon'])
  })

  it.each<[string, Bounds, string, number]>([
    ['a small frame', [[200, 100], [290, 160]], 'A', 1000],
    ['a frame wider than the canvas', [[-200, -100], [1200, 700]], 'A', 1000],
    ['a frame at the edge', [[850, 400], [1100, 560]], 'A', 1000],
    ['a frame too narrow for its projection', [[200, 100], [280, 400]], 'D', 1000],
    ['a frame too narrow for its bar and its distance', [[200, 100], [256, 400]], 'A', 531],
  ])('stays inside %s and the canvas', (_frame, bounds, code, scale) => {
    const [[x0, y0], [x1, y1]] = bounds
    const [label] = labelsOf([{ code, bounds, scale }])
    expect(label!.texts[0]).toBe(`Name ${code}`)
    for (const box of label!.boxes) {
      expect(box.left).toBeGreaterThanOrEqual(Math.max(0, x0))
      expect(box.top).toBeGreaterThanOrEqual(Math.max(0, y0))
      expect(box.right).toBeLessThanOrEqual(Math.min(CANVAS.width, x1))
      expect(box.bottom).toBeLessThanOrEqual(Math.min(CANVAS.height, y1))
    }
  })

  it('takes a corner that no frame above covers', () => {
    const [main] = labelsOf([
      { code: 'C', bounds: [[0, 0], [960, 500]] },
      { code: 'A', bounds: [[20, 20], [140, 300]] },
    ])
    expect(main!.boxes[0]!.left).toBeGreaterThan(480)
    expect(main!.boxes[0]!.top).toBeLessThan(100)

    expect(labelsOf([
      { code: 'C', bounds: [[100, 100], [300, 300]] },
      { code: 'A', bounds: [[90, 90], [310, 310]] },
    ]).map(label => label.texts[0])).toEqual(['Name A'])
  })

  it('writes one label for a shared frame, with what its territories have in common', () => {
    const bounds: Bounds = [[100, 100], [500, 400]]
    expect(labelsOf([{ code: 'A', bounds }, { code: 'B', bounds }]).map(label => label.texts)).toEqual([['Name A, Name B', 'Mercator', '500 km']])
    expect(labelsOf([{ code: 'A', bounds }, { code: 'B', bounds, scale: 3000 }]).map(label => label.texts)).toEqual([['Name A, Name B', 'Mercator']])
    expect(labelsOf([{ code: 'A', bounds }, { code: 'C', bounds }])[0]!.texts).not.toContain('Mercator')
  })
})
