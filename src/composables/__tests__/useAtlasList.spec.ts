import { afterEach, describe, expect, it } from 'vitest'
import { withSetup } from '@/__tests__/test-utils'
import { useAtlasList } from '@/composables/useAtlasList'
import i18n from '@/i18n'

function readAtlasList() {
  const { atlasList } = withSetup(() => useAtlasList())
  return atlasList.value.flatMap(group => group.options)
}

describe('useAtlasList', () => {
  afterEach(() => {
    i18n.global.locale.value = 'en'
  })

  it('names the layouts of an atlas in the current locale', () => {
    i18n.global.locale.value = 'fr'

    const france = readAtlasList().find(atlas => atlas.value === 'france')

    expect(france?.layouts.map(layout => layout.name)).toContain('Territoires habités, échelles ajustées')
  })

  it('lists at least one layout for each atlas', () => {
    expect(readAtlasList().filter(atlas => atlas.layouts.length === 0)).toEqual([])
  })
})
