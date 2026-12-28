import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import atlasRegistry from '#configs/atlas-registry.json'
import i18n from '../index'
import en from '../locales/en.json'
import fr from '../locales/fr.json'

function keysOf(messages: object, prefix = ''): string[] {
  return Object.entries(messages).flatMap(([key, value]) => {
    const path = `${prefix}${key}`
    return typeof value === 'object' && value !== null ? keysOf(value, `${path}.`) : [path]
  })
}

const sourceText = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .filter(path => /\.(?:ts|vue)$/.test(path) && !path.split(/[\\/]/).includes('__tests__'))
  .map(path => readFileSync(join('src', path), 'utf8'))
  .join('\n')

// A key built by a template literal such as `steps.${id}.title` matches steps.<segment>.title
const keyTemplates = [...sourceText.matchAll(/`([a-z][\w.]*\$\{[^`]*)`/gi)]
  .map(([, template]) => new RegExp(`^${template.split(/\$\{[^}]*\}/).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^.]+')}$`))

// The French texts of a file: every text of the French messages, the `fr` of each label of a configuration
function frenchTexts(node: unknown, isFrench: boolean): string[] {
  if (typeof node === 'string') {
    return isFrench ? [node] : []
  }
  return typeof node === 'object' && node !== null
    ? Object.entries(node).flatMap(([key, value]) => frenchTexts(value, isFrench || key === 'fr'))
    : []
}

function isRead(key: string): boolean {
  return ['\'', '"', '`'].some(quote => sourceText.includes(`${quote}${key}${quote}`))
    || keyTemplates.some(template => template.test(key))
}

describe('locales', () => {
  it('declare each key that the code names', () => {
    const named = [...sourceText.matchAll(/(?:\bt\(|\b(?:label|title)Key: )'([\w-]+(?:\.[\w-]+)+)'/g)].map(([, key]) => key!)
    expect(named.length).toBeGreaterThan(0)
    expect(named.filter(key => !keysOf(en).includes(key))).toEqual([])
  })

  it('declare the same keys in each language', () => {
    expect(keysOf(en).sort()).toEqual(keysOf(fr).sort())
  })

  it('declare only keys that the code reads', () => {
    expect(keysOf(en).filter(key => !isRead(key))).toEqual([])
  })

  it('put a no-break space before the double punctuation of French and inside its quotation marks', () => {
    const explanations = readdirSync('configs/explanations').map(file => JSON.parse(readFileSync(join('configs/explanations', file), 'utf8')) as unknown)
    const texts = [...frenchTexts(fr, true), ...[atlasRegistry, ...explanations].flatMap(file => frenchTexts(file, false))]

    // A letter, a digit or a bracket glued to the mark misses its space too, except in an address or a time
    expect(texts.filter(text => / [:;!?»]|[\p{L}\d)}][;!?»]|[\p{L}\d)}]:(?!\/\/|\d)|«[^\u00A0]/u.test(text))).toEqual([])
  })

  it('compile every message in each language without syntax errors', () => {
    for (const locale of ['en', 'fr'] as const) {
      for (const key of keysOf(en)) {
        expect(() => i18n.global.t(key, {}, { locale })).not.toThrow()
      }
    }
  })
})
