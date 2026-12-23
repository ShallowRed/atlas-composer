export type JsonTokenKind = 'key' | 'string' | 'number' | 'boolean' | 'null' | 'punctuation' | 'whitespace'

export interface JsonToken {
  kind: JsonTokenKind
  text: string
}

const JSON_TOKEN_PATTERN = /("(?:\\.|[^"\\])*")|(-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false)\b|\b(null)\b|([{}[\]:,])|(\s+)/g

function isFollowedByColon(source: string, index: number): boolean {
  let cursor = index
  while (cursor < source.length && /\s/.test(source.charAt(cursor))) {
    cursor++
  }
  return source.charAt(cursor) === ':'
}

export function tokenizeJson(source: string): JsonToken[] {
  const tokens: JsonToken[] = []
  let cursor = 0

  for (const match of source.matchAll(JSON_TOKEN_PATTERN)) {
    const start = match.index
    if (start > cursor) {
      tokens.push({ kind: 'punctuation', text: source.slice(cursor, start) })
    }
    const text = match[0]
    let kind: JsonTokenKind
    if (match[1] !== undefined) {
      kind = isFollowedByColon(source, start + text.length) ? 'key' : 'string'
    }
    else if (match[2] !== undefined) {
      kind = 'number'
    }
    else if (match[3] !== undefined) {
      kind = 'boolean'
    }
    else if (match[4] !== undefined) {
      kind = 'null'
    }
    else if (match[5] !== undefined) {
      kind = 'punctuation'
    }
    else {
      kind = 'whitespace'
    }
    tokens.push({ kind, text })
    cursor = start + text.length
  }

  if (cursor < source.length) {
    tokens.push({ kind: 'punctuation', text: source.slice(cursor) })
  }

  return tokens
}
