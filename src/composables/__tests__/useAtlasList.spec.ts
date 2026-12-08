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

    expect(france?.layouts.map(layout => layout.name)).toContain('Composite personnalisée par défaut')
  })

  it('lists no layout for the atlas of the free world', () => {
    expect(readAtlasList().find(atlas => atlas.value === 'world')?.layouts).toEqual([])
  })
})
