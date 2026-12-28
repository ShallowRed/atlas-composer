import { expect, it } from 'vitest'
import atlasRegistry from '#configs/atlas-registry.json'
import router from '@/router'
import { ATLAS_PAGES, PAGE_PATHS } from '../page-paths'

it('lists each route that has an address of its own, besides the home page', () => {
  expect(router.getRoutes().map(({ path }) => path).sort()).toEqual(['/', '/:pathMatch(.*)*', ...Object.values(PAGE_PATHS), ...ATLAS_PAGES.map(({ path }) => path)].sort())
})

it('gives a page to each atlas that has a preset', () => {
  const expected = atlasRegistry.atlases.filter(({ id }) => id !== 'world').map(({ id }) => `/atlas/${id}`)
  expect(ATLAS_PAGES.map(({ path }) => path)).toEqual(expected)
})

it('opens another page at its top, keeps the place on the same page and gives it back on the return', () => {
  const scrollTo = (to: string, from: string, saved: { left: number, top: number } | null = null) =>
    router.options.scrollBehavior!(router.resolve(to) as never, router.resolve(from) as never, saved)

  expect(scrollTo('/atlas/europe', '/atlas/france')).toEqual({ top: 0 })
  expect(scrollTo('/atlas/europe?preset=europe-adjusted-east', '/atlas/europe')).toBe(false)
  expect(scrollTo('/atlas/france', '/atlas/europe', { left: 0, top: 300 })).toEqual({ left: 0, top: 300 })
})

it('opens the section of the address on a page that has sections, and not the composition of a shared link', () => {
  const scrollTo = (to: string) => router.options.scrollBehavior!(router.resolve(to) as never, router.resolve('/examples') as never, null)

  expect(scrollTo('/examples#proj')).toEqual({ el: '#proj', top: 0 })
  expect(scrollTo('/#composition=abc')).toEqual({ top: 0 })
})

it('opens from /atlas the page of the atlas in its address, or of the default one', async () => {
  const opened = async (address: string) => {
    await router.push(address)
    return router.currentRoute.value.fullPath
  }

  expect(await opened('/atlas')).toBe('/atlas/france')
  expect(await opened('/atlas?atlas=europe&preset=europe-adjusted-east')).toBe('/atlas/europe?preset=europe-adjusted-east')
  expect(await opened('/atlas?atlas=atlantis')).toBe('/atlas/france')
})
