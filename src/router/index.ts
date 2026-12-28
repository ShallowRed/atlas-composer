import type { I18nValue } from '#types'
import { createRouter, createWebHistory } from 'vue-router'
import AboutView from '@/views/AboutView.vue'
import AtlasesView from '@/views/AtlasesView.vue'
import AtlasView from '@/views/AtlasView.vue'
import ExamplesView from '@/views/ExamplesView.vue'
import MapView from '@/views/MapView.vue'
import NotFoundView from '@/views/NotFoundView.vue'
import PrivacyView from '@/views/PrivacyView.vue'
import { ATLAS_PAGES, PAGE_PATHS } from './page-paths'

declare module 'vue-router' {
  interface RouteMeta {
    /** Translation key of the page name shown before the application name in the document title */
    titleKey?: string
    /** Page name of an atlas, in place of a translation key */
    title?: I18nValue
    nav?: { labelKey: string }
    fillViewport?: boolean
    /** The page takes more width than a column of text */
    isWide?: boolean
  }
}

function sectionOffset(hash: string): number {
  const section = document.querySelector(hash)
  return section ? Number.parseFloat(getComputedStyle(section).scrollMarginTop) || 0 : 0
}

const router = createRouter({
  // A choice in the address of the same page keeps the place of the reader
  scrollBehavior: (to, from, savedPosition) => savedPosition ?? (to.meta.hasSections && to.hash ? { el: to.hash, top: sectionOffset(to.hash) } : to.path !== from.path && { top: 0 }),
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'map',
      component: MapView,
      meta: {
        nav: { labelKey: 'nav.map' },
        fillViewport: true,
      },
    },
    {
      path: PAGE_PATHS.atlases,
      name: 'atlases',
      component: AtlasesView,
      meta: {
        titleKey: 'nav.atlases',
        nav: { labelKey: 'nav.atlases' },
      },
    },
    ...ATLAS_PAGES.map(({ atlasId, name, path }) => ({
      path,
      name: `atlas-${atlasId}`,
      component: AtlasView,
      props: { atlasId },
      meta: { title: name },
    })),
    {
      path: PAGE_PATHS.examples,
      name: 'examples',
      component: ExamplesView,
      meta: {
        titleKey: 'nav.examples',
        isWide: true,
        hasSections: true,
        nav: { labelKey: 'nav.examples' },
      },
    },
    {
      path: PAGE_PATHS.about,
      name: 'about',
      component: AboutView,
      meta: {
        titleKey: 'nav.about',
        nav: { labelKey: 'nav.about' },
      },
    },
    {
      path: PAGE_PATHS.privacy,
      name: 'privacy',
      component: PrivacyView,
      meta: {
        titleKey: 'privacy.title',
      },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: NotFoundView,
      meta: {
        titleKey: 'notFound.title',
      },
    },
  ],
})

export default router
