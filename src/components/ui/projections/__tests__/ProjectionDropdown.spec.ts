import type { GeoProjection } from 'd3-geo'
import type { ProjectionDefinition, ProjectionRecommendation } from '@/core/projections/types'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ProjectionDropdown from '@/components/ui/projections/ProjectionDropdown.vue'
import ProjectionInfo from '@/components/ui/projections/ProjectionInfo.vue'
import { ProjectionCategory, ProjectionFamily } from '@/core/projections/types'
import i18n from '@/i18n'
import { createProjectionId } from '@/types/branded'
import { getCategoryIcon } from '@/utils/projection-icons'

const SAMPLE_PROJECTION: ProjectionDefinition = {
  id: createProjectionId('conic-conformal'),
  name: 'projections.conicConformal.name',
  description: 'projections.conicConformal.description',
  category: ProjectionCategory.CONIC,
  family: ProjectionFamily.CONIC,
  create: () => ({} as GeoProjection),
  capabilities: {
    preserves: ['angle'],
    distorts: ['area'],
    supportsComposite: true,
  },
  creator: 'Johann Heinrich Lambert',
  year: 1772,
}

describe('projectionDropdown', () => {
  it('gives the menu the translated name and the icon of each category, and the translated name of each projection', async () => {
    i18n.global.locale.value = 'en'
    const recommendations: ProjectionRecommendation[] = [
      { projection: SAMPLE_PROJECTION, level: 'good', score: 80 },
    ]
    const wrapper = mount(ProjectionDropdown, {
      props: {
        label: 'Projection',
        modelValue: createProjectionId('conic-conformal'),
        projectionGroups: [{ category: ProjectionCategory.CONIC, options: [{ value: 'conic-conformal', label: 'projections.conicConformal.name' }] }],
        recommendations,
      },
      global: { plugins: [i18n] },
    })

    // Info button sits in the flex header flow
    const infoButton = wrapper.find(`button[aria-label="${i18n.global.t('common.showProjectionInformation')}"]`)
    expect(infoButton.exists()).toBe(true)
    expect(infoButton.classes()).not.toContain('absolute')

    await wrapper.find('button[aria-haspopup]').trigger('click')

    const title = wrapper.find('.menu-title')
    expect(title.text()).toBe(i18n.global.t('projections.categories.CONIC'))
    expect(title.find('i').classes()).toContain(getCategoryIcon(ProjectionCategory.CONIC))

    const option = wrapper.find('[role="option"]')
    expect(option.text()).toContain(i18n.global.t('projections.conicConformal.name'))
    expect(option.find('i.ri-star-half-line').exists()).toBe(true)
    expect(option.find('.sr-only').text()).toContain(i18n.global.t('projections.recommendation.good'))
  })

  it('renders ProjectionInfo with a compact h3 heading, no dividers, and tabular year', () => {
    i18n.global.locale.value = 'en'
    const wrapper = mount(ProjectionInfo, {
      props: { projection: SAMPLE_PROJECTION, showMetadata: true },
      global: { plugins: [i18n] },
    })

    expect(wrapper.find('.divider').exists()).toBe(false)
    expect(wrapper.find('h3').classes()).not.toContain('text-2xl')
    expect(wrapper.text()).toContain('1772')
    expect(wrapper.find('.tabular-nums').text()).toContain('1772')
  })
})
