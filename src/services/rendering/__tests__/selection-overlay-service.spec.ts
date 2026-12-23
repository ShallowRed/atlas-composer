import { describe, expect, it, vi } from 'vitest'
import { cornerHitSize, frameHandles } from '@/core/positioning'
import { SelectionOverlayService } from '../selection-overlay-service'

function createSvg(width = 960, height = 500): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
  return svg
}

function rectAttrs(el: Element) {
  const x = Number(el.getAttribute('x'))
  const y = Number(el.getAttribute('y'))
  const width = Number(el.getAttribute('width'))
  const height = Number(el.getAttribute('height'))
  return { x, y, width, height, right: x + width, bottom: y + height }
}

describe('selectionOverlayService', () => {
  it('lifts the dimension pill clearly above the bottom-center handle hit box on desktop and mobile scales', () => {
    for (const { unit, hit } of [{ unit: 1.07, hit: 20 }, { unit: 2.7, hit: 44 }]) {
      const svg = createSvg(960, 500)
      const visible = { left: 170, top: 0, right: 690, bottom: 500 }
      const beyond = { left: false, top: false, right: false, bottom: false }
      const hitCanvas = hit * unit
      SelectionOverlayService.drawSelection(svg, {
        visible,
        beyond,
        handles: frameHandles(visible, beyond, hitCanvas),
        cornerHitSize: cornerHitSize(visible, hitCanvas) / unit,
        sideHitSize: hit,
        label: '520 × 500 px',
        canvas: { width: 960, height: 500 },
        unit,
        onHandlePointerDown: vi.fn(),
      })

      const pill = rectAttrs(svg.querySelector('.selection-label-bg')!)
      const bottomHandle = svg.querySelector('.selection-handle[data-handle="6"]')!
      const bottomHit = rectAttrs(bottomHandle.querySelector('.selection-handle-hit')!)
      const bottomVisible = rectAttrs(bottomHandle.querySelectorAll('rect')[1]!)

      expect(pill.bottom).toBeLessThan(bottomHit.y)
      expect(pill.bottom).toBeLessThan(bottomVisible.y)
      expect(bottomHit.width).toBeCloseTo(hit * unit, 3)
      expect(bottomHit.height).toBeCloseTo(hit * unit, 3)
      expect(bottomHit.bottom).toBeLessThanOrEqual(500)
    }
  })

  it('clamps the label horizontally within the SVG viewBox on left and right edge insets', () => {
    const beyond = { left: false, top: false, right: false, bottom: false }
    const leftSvg = createSvg(960, 500)
    const leftVisible = { left: 0, top: 100, right: 24, bottom: 160 }
    SelectionOverlayService.drawSelection(leftSvg, {
      visible: leftVisible,
      beyond,
      handles: frameHandles(leftVisible, beyond, 20),
      cornerHitSize: cornerHitSize(leftVisible, 20),
      sideHitSize: 20,
      label: 'X -450 px · Y 120 px',
      canvas: { width: 960, height: 500 },
      unit: 1,
      onHandlePointerDown: vi.fn(),
    })

    const leftPill = rectAttrs(leftSvg.querySelector('.selection-label-bg')!)
    expect(leftPill.x).toBeGreaterThanOrEqual(0)
    expect(leftPill.right).toBeLessThanOrEqual(960)

    const rightSvg = createSvg(960, 500)
    const rightVisible = { left: 936, top: 100, right: 960, bottom: 160 }
    SelectionOverlayService.drawSelection(rightSvg, {
      visible: rightVisible,
      beyond,
      handles: frameHandles(rightVisible, beyond, 20),
      cornerHitSize: cornerHitSize(rightVisible, 20),
      sideHitSize: 20,
      label: 'X 450 px · Y 120 px',
      canvas: { width: 960, height: 500 },
      unit: 1,
      onHandlePointerDown: vi.fn(),
    })

    const rightPill = rectAttrs(rightSvg.querySelector('.selection-label-bg')!)
    expect(rightPill.x).toBeGreaterThanOrEqual(0)
    expect(rightPill.right).toBeLessThanOrEqual(960)
  })

  it('draws hover with a dashed lower-opacity outline and clamped territory label beneath active selection', () => {
    const svg = createSvg(960, 500)
    const selectionGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    selectionGroup.setAttribute('class', 'map-selection')
    svg.appendChild(selectionGroup)

    SelectionOverlayService.drawHover(svg, { left: 0, top: 20, right: 60, bottom: 50 }, 1, 'Saint-Martin')

    const hover = svg.querySelector('.map-hover')!
    expect(hover).not.toBeNull()
    expect(hover.nextElementSibling).toBe(selectionGroup)

    const outline = hover.querySelector('rect')!
    expect(outline.getAttribute('stroke-dasharray')).toBeTruthy()
    expect(Number(outline.getAttribute('stroke-opacity'))).toBeLessThan(1)

    const hoverText = hover.querySelector('.hover-label')!
    expect(hoverText.textContent).toBe('Saint-Martin')
    const hoverBg = rectAttrs(hover.querySelector('.hover-label-bg')!)
    expect(hoverBg.x).toBeGreaterThanOrEqual(0)
    expect(hoverBg.right).toBeLessThanOrEqual(960)
  })

  it('maps every handle index to its directional resize cursor', () => {
    expect(SelectionOverlayService.cursorOf(0)).toBe('nwse-resize')
    expect(SelectionOverlayService.cursorOf(1)).toBe('nesw-resize')
    expect(SelectionOverlayService.cursorOf(4)).toBe('ns-resize')
    expect(SelectionOverlayService.cursorOf(5)).toBe('ew-resize')
  })
})
