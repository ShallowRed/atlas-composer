import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import ParameterValidationFeedback from '../ParameterValidationFeedback.vue'

describe('parameterValidationFeedback', () => {
  const initialLocale = i18n.global.locale.value

  afterEach(() => {
    i18n.global.locale.value = initialLocale
  })

  it('shows each issue in the language of the application', () => {
    i18n.global.locale.value = 'fr'
    const wrapper = mount(ParameterValidationFeedback, {
      props: { issues: [
        { code: 'PARAMETER_NOT_ABOVE', parameter: 'scaleMultiplier', min: 0 },
        { code: 'PARAMETER_NOT_PAIR', parameter: 'center' },
      ] },
      global: { plugins: [i18n] },
    })

    expect(wrapper.findAll('li').map(item => item.text())).toEqual([
      'Le paramètre Facteur d\'échelle doit valoir plus de 0',
      'Le paramètre Centre doit avoir 2 nombres',
    ])
    expect(wrapper.find('h3').exists()).toBe(false)
    expect(wrapper.find('p.font-semibold').text()).toBe('Erreur de validation')
  })
})
