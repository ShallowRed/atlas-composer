import type { DrawnBasemapSource } from '@/core/basemap'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BASEMAP_SOURCE_DEFINITIONS } from '@/core/basemap'
import { mapAttribution, OUTLINE_ATTRIBUTION } from '@/core/view'
import { ImageExportService } from '../image-export-service'
import { MapRenderCoordinator } from '../map-render-coordinator'

// The map with an image of each of these basemaps, none of them decoded yet
function createTestSvg(...basemaps: DrawnBasemapSource[]): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 960 500')

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', 'M0,0L10,10')
  path.setAttribute('stroke', 'currentColor')
  svg.appendChild(path)

  for (const source of basemaps) {
    void MapRenderCoordinator.insertBasemap(svg, { url: `https://example.org/${source}.png`, source })
  }

  document.body.appendChild(svg)
  return svg
}

// happy-dom serializes a no-break space as an entity of HTML, which XML does not define
function parse(markup: string): Element {
  return new DOMParser().parseFromString(markup.replaceAll('&nbsp;', '\u00A0'), 'image/svg+xml').documentElement
}

function attributionOf(root: Element): string {
  return [...root.querySelectorAll('text tspan')].map(line => line.textContent).join(' ')
}

describe('imageExportService', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.replaceChildren()
    document.head.querySelectorAll('style').forEach(sheet => sheet.remove())
  })

  it('serializes to a standalone SVG document of the size of the canvas, whatever the box of the map on screen', async () => {
    const svg = createTestSvg()
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 981, 628.5))

    const result = await ImageExportService.toSvgString(svg)

    expect(result).toContain('xmlns="http://www.w3.org/2000/svg"')
    expect(result).toContain('<path')
    expect(result).toContain('width="960"')
    expect(result).toContain('height="500"')
  })

  it('writes the attribution of the drawn basemap under the map, on lines that fit the canvas, and keeps the map clipped to its canvas', async () => {
    const root = parse(await ImageExportService.toSvgString(createTestSvg('relief')))
    const map = root.querySelector('svg')!
    const lines = [...root.querySelectorAll('text tspan')]

    expect([map.getAttribute('viewBox'), map.getAttribute('width'), map.getAttribute('height')]).toEqual(['0 0 960 500', '960', '500'])
    expect(map.querySelector('path')).not.toBeNull()
    const characterWidth = 0.5 * Number(root.querySelector('text')!.getAttribute('font-size'))
    expect(Math.max(...lines.map(line => line.textContent.length * characterWidth))).toBeLessThanOrEqual(960)
    expect(lines.length).toBeGreaterThan(1)
    expect(attributionOf(root)).toBe(BASEMAP_SOURCE_DEFINITIONS.relief.attribution)
    const baselines = lines.map(line => Number(line.getAttribute('y')))
    expect(baselines[0]).toBeGreaterThan(500)
    expect(Number(root.getAttribute('height'))).toBeGreaterThan(baselines.at(-1)!)
    expect(root.getAttribute('viewBox')).toBe(`0 0 960 ${root.getAttribute('height')}`)
  })

  it('names both sources while a basemap replaces another one', async () => {
    const root = parse(await ImageExportService.toSvgString(createTestSvg('relief', 'relief', 'imagery')))

    expect(attributionOf(root)).toBe(`${BASEMAP_SOURCE_DEFINITIONS.relief.attribution} · ${BASEMAP_SOURCE_DEFINITIONS.imagery.attribution}`)
  })

  it.each([
    ['visible', `Outlines: ${OUTLINE_ATTRIBUTION}`],
    ['hidden', ''],
  ])('cites the sources of the outlines of a map whose page keeps them %s', async (visibility, attribution) => {
    const sheet = document.createElement('style')
    sheet.textContent = `.borders path { visibility: ${visibility} }`
    document.head.appendChild(sheet)
    const svg = createTestSvg()
    const borders = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    borders.setAttribute('class', 'borders')
    borders.append(svg.querySelector('path')!)
    svg.append(borders)

    expect(attributionOf(parse(await ImageExportService.toSvgString(svg)))).toBe(attribution)
  })

  it('cites the source of the departments that the map draws', async () => {
    const svg = createTestSvg()
    const departments = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    departments.setAttribute('class', 'departments')
    svg.append(departments)

    expect(attributionOf(parse(await ImageExportService.toSvgString(svg)))).toBe(mapAttribution({ basemaps: [], outlines: false, departments: true }))
  })

  it('rasterizes the map with its attribution, at twice its size', async () => {
    const svg = createTestSvg('relief')
    const blobs = vi.spyOn(URL, 'createObjectURL')
    vi.spyOn(HTMLImageElement.prototype, 'src', 'set').mockImplementation(function (this: HTMLImageElement) {
      queueMicrotask(() => this.onload?.(new Event('load')))
    })
    const drawImage = vi.fn()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob()))

    await ImageExportService.svgToPngBlob(svg)

    const root = parse(await (blobs.mock.calls[0]![0] as Blob).text())
    expect(attributionOf(root)).toBe(BASEMAP_SOURCE_DEFINITIONS.relief.attribution)
    expect(drawImage.mock.calls[0]!.slice(1)).toEqual([0, 0, 1920, 2 * Number(root.getAttribute('height'))])
  })

  it('writes the computed colors in the style of each element, readable outside the page', async () => {
    // A rule of the page that a file opened alone would not have
    const sheet = document.createElement('style')
    sheet.textContent = 'path { fill: rgb(10, 20, 30) }'
    document.head.appendChild(sheet)
    const svg = createTestSvg()

    const result = await ImageExportService.toSvgString(svg)

    expect(result).toMatch(/<path[^>]*style="[^"]*fill: rgb\(10, 20, 30\)/)
  })

  it('does not mutate the source SVG', async () => {
    const svg = createTestSvg()
    await ImageExportService.toSvgString(svg)

    expect(svg.hasAttribute('width')).toBe(false)
    expect(svg.querySelector('path')?.getAttribute('style')).toBeNull()
  })

  it('strips editor-only selection, hover and pointer overlays while preserving map overlays and computed styles', async () => {
    const sheet = document.createElement('style')
    sheet.textContent = 'path.territory { fill: rgb(12, 34, 56) }'
    document.head.appendChild(sheet)
    const svg = createTestSvg()
    svg.querySelector('path')!.setAttribute('class', 'territory')

    const borderZones = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    borderZones.setAttribute('class', 'border-zone-overlays')
    const zoneRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
    zoneRect.setAttribute('class', 'border-zone-overlay')
    borderZones.appendChild(zoneRect)
    svg.appendChild(borderZones)

    const mapOverlays = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    mapOverlays.setAttribute('class', 'map-overlays')
    const limitRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
    limitRect.setAttribute('class', 'map-limits')
    mapOverlays.appendChild(limitRect)
    svg.appendChild(mapOverlays)

    const frameLabels = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    frameLabels.setAttribute('class', 'frame-labels')
    const frameLabel = document.createElementNS('http://www.w3.org/2000/svg', 'text')
    frameLabel.setAttribute('paint-order', 'stroke')
    frameLabel.textContent = 'Guadeloupe'
    frameLabels.appendChild(frameLabel)
    svg.appendChild(frameLabels)

    const hover = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    hover.setAttribute('class', 'map-hover')
    hover.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'rect'))
    svg.appendChild(hover)

    const selection = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    selection.setAttribute('class', 'map-selection')
    const handle = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    handle.setAttribute('class', 'selection-handle')
    selection.appendChild(handle)
    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text')
    label.setAttribute('class', 'selection-label')
    label.textContent = '520 × 500 px'
    selection.appendChild(label)
    svg.appendChild(selection)

    const result = await ImageExportService.toSvgString(svg)

    expect(result).not.toContain('map-selection')
    expect(result).not.toContain('selection-handle')
    expect(result).not.toContain('selection-label')
    expect(result).not.toContain('map-hover')
    expect(result).not.toContain('border-zone-overlays')
    expect(result).not.toContain('border-zone-overlay')
    expect(result).toContain('map-overlays')
    expect(result).toContain('map-limits')
    expect(result).toMatch(/<g[^>]*class="frame-labels"[^>]*><text[^>]*paint-order="stroke"[^>]*>Guadeloupe</)
    expect(result).toMatch(/<path[^>]*class="territory"[^>]*style="[^"]*fill: rgb\(12, 34, 56\)/)

    // Source SVG keeps its interactive editor overlays intact
    expect(svg.querySelector('.map-selection')).not.toBeNull()
    expect(svg.querySelector('.map-hover')).not.toBeNull()
    expect(svg.querySelector('.border-zone-overlays')).not.toBeNull()
  })

  it('produces an SVG blob with the right MIME type', async () => {
    const svg = createTestSvg()
    const blob = await ImageExportService.svgToBlob(svg)

    expect(blob.type).toContain('image/svg+xml')
    expect(blob.size).toBeGreaterThan(0)
  })

  it('writes the basemap image of a blob URL in a data URL, readable outside the page', async () => {
    const svg = createTestSvg()
    const image = document.createElementNS('http://www.w3.org/2000/svg', 'image')
    image.setAttribute('href', 'blob:http://localhost/basemap')
    svg.appendChild(image)
    // The image of the blob URL loads, and the canvas encodes it
    vi.spyOn(HTMLImageElement.prototype, 'src', 'set').mockImplementation(function (this: HTMLImageElement) {
      queueMicrotask(() => this.onload?.(new Event('load')))
    })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,cG5n')

    const result = await ImageExportService.toSvgString(svg)

    expect(result).toContain('href="data:image/png;base64,cG5n"')
    expect(image.getAttribute('href')).toBe('blob:http://localhost/basemap')
  })

  it('returns null when no map SVG is in the document', () => {
    expect(ImageExportService.findMapSvg()).toBeNull()
  })

  it('finds the map SVG inside a map-plot container', () => {
    const container = document.createElement('div')
    container.className = 'map-plot'
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    container.appendChild(svg)
    document.body.appendChild(container)

    expect(ImageExportService.findMapSvg()).toBe(svg)
  })
})
