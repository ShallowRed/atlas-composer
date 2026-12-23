import { describe, expect, it } from 'vitest'
import { tokenizeJson } from '../json-tokens'

describe('tokenizeJson', () => {
  it('classifies keys, strings, numbers, booleans, null, punctuation and whitespace', () => {
    const source = JSON.stringify({
      version: '1.2',
      scale: -2700.5,
      scientific: 1.5e-7,
      enabled: true,
      disabled: false,
      empty: null,
      items: ['a:b', 'escaped "quote"'],
    }, null, 2)

    const tokens = tokenizeJson(source)

    expect(tokens.map(token => token.text).join('')).toBe(source)
    expect(tokens.filter(token => token.kind === 'key').map(token => token.text)).toEqual([
      '"version"',
      '"scale"',
      '"scientific"',
      '"enabled"',
      '"disabled"',
      '"empty"',
      '"items"',
    ])
    expect(tokens.filter(token => token.kind === 'string').map(token => token.text)).toEqual([
      '"1.2"',
      '"a:b"',
      '"escaped \\"quote\\""',
    ])
    expect(tokens.filter(token => token.kind === 'number').map(token => token.text)).toEqual([
      '-2700.5',
      '1.5e-7',
    ])
    expect(tokens.filter(token => token.kind === 'boolean').map(token => token.text)).toEqual([
      'true',
      'false',
    ])
    expect(tokens.filter(token => token.kind === 'null').map(token => token.text)).toEqual([
      'null',
    ])
    expect(tokens.some(token => token.kind === 'punctuation')).toBe(true)
    expect(tokens.some(token => token.kind === 'whitespace')).toBe(true)
  })

  it('recognizes keys with spaces before the colon and returns an empty list for empty input', () => {
    expect(tokenizeJson('')).toEqual([])
    expect(tokenizeJson('{"key" : "value"}')).toEqual([
      { kind: 'punctuation', text: '{' },
      { kind: 'key', text: '"key"' },
      { kind: 'whitespace', text: ' ' },
      { kind: 'punctuation', text: ':' },
      { kind: 'whitespace', text: ' ' },
      { kind: 'string', text: '"value"' },
      { kind: 'punctuation', text: '}' },
    ])
  })

  it('preserves unexpected characters verbatim without dropping text', () => {
    const source = '// error'
    const tokens = tokenizeJson(source)
    expect(tokens.map(token => token.text).join('')).toBe(source)
  })
})
