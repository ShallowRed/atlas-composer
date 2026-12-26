import { describe, expect, it } from 'vitest'
import { scaleBarFor } from '@/core/view'

describe('scale bar', () => {
  it.each([
    [2, 80, { kilometers: 100, length: 50 }],
    [1, 80, { kilometers: 50, length: 50 }],
    [0.4, 80, { kilometers: 20, length: 50 }],
    [0.004, 80, { kilometers: 0.2, length: 50 }],
  ])('takes the longest round distance at %d km per unit in %d units', (kilometersPerUnit, maxLength, bar) => {
    expect(scaleBarFor(kilometersPerUnit, maxLength)).toEqual(bar)
  })

  it('has no bar without a distance or a width', () => {
    expect(scaleBarFor(Number.NaN, 80)).toBeNull()
    expect(scaleBarFor(0, 80)).toBeNull()
    expect(scaleBarFor(2, -5)).toBeNull()
  })
})
