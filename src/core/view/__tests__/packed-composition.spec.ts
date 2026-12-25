import { describe, expect, it } from 'vitest'
import { packComposition, unpackComposition } from '../packed-composition'

const VALUE = { name: 'Mayotte, 東京, São Tomé', bounds: [[-12.5, 34], [32, 60.25]], territories: ['ZZ-1', 'FR-GP', 'FR-GF'] }
const LIMIT = 1024 * 1024

describe('packed composition', () => {
  it('holds only characters that an address keeps, and reads back the value', async () => {
    const packed = await packComposition(JSON.stringify(VALUE))

    expect(packed).toMatch(/^[\w-]+$/)
    expect(await unpackComposition(packed, LIMIT)).toEqual(VALUE)
  })

  it('refuses a text of which a character changed', async () => {
    const packed = await packComposition(JSON.stringify(VALUE))

    // Without the last character, which can change without changing a byte
    for (let index = 0; index < packed.length - 1; index++) {
      const changed = `${packed.slice(0, index)}${packed[index] === 'A' ? 'B' : 'A'}${packed.slice(index + 1)}`
      expect(await unpackComposition(changed, LIMIT), `character ${index}`).toBeNull()
    }
  })

  it('refuses a cut text', async () => {
    const packed = await packComposition(JSON.stringify(VALUE))

    for (let length = 0; length < packed.length - 1; length++) {
      expect(await unpackComposition(packed.slice(0, length), LIMIT), `length ${length}`).toBeNull()
    }
  })

  it.each(['%', 'eJyrVkrOSSxW.', 'é'])('refuses the text %s', async (packed) => {
    expect(await unpackComposition(packed, LIMIT)).toBeNull()
  })

  it('refuses a text longer than the limit once read', async () => {
    const packed = await packComposition(JSON.stringify('a'.repeat(LIMIT)))

    expect(packed.length).toBeLessThan(2000)
    expect(await unpackComposition(packed, LIMIT)).toBeNull()
    expect(await unpackComposition(packed, LIMIT + 2)).toHaveLength(LIMIT)
  })

  it('refuses a text that is not JSON', async () => {
    expect(await unpackComposition(await packComposition('{"name":'), LIMIT)).toBeNull()
  })
})
