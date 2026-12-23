import { afterEach, describe, expect, it, vi } from 'vitest'
import { ImageExportService } from '../image-export-service'

function createTestSvg(): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 960 500')

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', 'M0,0L10,10')
  path.setAttribute('stroke', 'currentColor')
  svg.appendChild(path)

  document.body.appendChild(svg)
  return svg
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
