import { shallowRef, triggerRef } from 'vue'

const FONTS = { name: [600, 13], small: [600, 12], detail: [400, 12] } as const
// The mean width of a letter over its size, for a browser without a canvas
const LETTER_WIDTH = 0.55

// The width of the texts of a map in its font, measured again when the font has loaded
export function useTextWidth() {
  const context = document.createElement('canvas').getContext('2d')
  const family = shallowRef(getComputedStyle(document.documentElement).fontFamily)
  void document.fonts?.ready.then(() => triggerRef(family))

  return (text: string, kind: keyof typeof FONTS): number => {
    const [weight, size] = FONTS[kind]
    if (!context) {
      return text.length * size * LETTER_WIDTH
    }
    context.font = `${weight} ${size}px ${family.value}`
    return context.measureText(text).width
  }
}
