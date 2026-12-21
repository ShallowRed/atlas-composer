import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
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

function isRead(key: string): boolean {
  return ['\'', '"', '`'].some(quote => sourceText.includes(`${quote}${key}${quote}`))
    || keyTemplates.some(template => template.test(key))
}

describe('locales', () => {
  it('declare the same keys in each language', () => {
    expect(keysOf(en).sort()).toEqual(keysOf(fr).sort())
  })

  it('declare only keys that the code reads', () => {
    expect(keysOf(en).filter(key => !isRead(key))).toEqual([])
  })

  it('compile every message in each language without syntax errors', () => {
    for (const locale of ['en', 'fr'] as const) {
      for (const key of keysOf(en)) {
        expect(() => i18n.global.t(key, {}, { locale })).not.toThrow()
      }
    }
  })
})
