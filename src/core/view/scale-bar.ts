export interface ScaleBar {
  kilometers: number
  // In units of the canvas
  length: number
}

// The longest bar of 1, 2 or 5 times a power of ten kilometers that fits a width of the canvas, null when no distance can be measured
export function scaleBarFor(kilometersPerUnit: number, maxLength: number): ScaleBar | null {
  const longest = kilometersPerUnit * maxLength
  if (!Number.isFinite(longest) || longest <= 0) {
    return null
  }
  const exponent = Math.floor(Math.log10(longest))
  const leading = longest / 10 ** exponent
  const step = leading >= 5 ? 5 : leading >= 2 ? 2 : 1
  // A negative power of ten is not exact
  const kilometers = exponent < 0 ? step / 10 ** -exponent : step * 10 ** exponent
  return { kilometers, length: kilometers / kilometersPerUnit }
}
