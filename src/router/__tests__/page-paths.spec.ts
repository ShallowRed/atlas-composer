import { expect, it } from 'vitest'
import router from '@/router'
import { PAGE_PATHS } from '../page-paths'

it('lists each route that has an address of its own, besides the home page', () => {
  expect(router.getRoutes().map(({ path }) => path).sort()).toEqual(['/', '/:pathMatch(.*)*', ...Object.values(PAGE_PATHS)].sort())
})
