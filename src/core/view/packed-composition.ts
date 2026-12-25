// The compression of a composition in a link. The checksum of the zlib format refuses a link of which a character changed on its way
const FORMAT = 'deflate'

function toBase64Url(bytes: Uint8Array): string {
  const binary = Array.from(bytes, byte => String.fromCharCode(byte)).join('')
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'))
  return Uint8Array.from(binary, character => character.charCodeAt(0))
}

// Stops at the first chunk that goes beyond the size: a short text can hold a very long one
async function readText(stream: ReadableStream<Uint8Array>, maxBytes: number): Promise<string> {
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const reader = stream.getReader()
  let text = ''
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) {
      return text + decoder.decode()
    }
    size += value.byteLength
    if (size > maxBytes) {
      await reader.cancel()
      throw new RangeError(`More than ${maxBytes} bytes`)
    }
    text += decoder.decode(value, { stream: true })
  }
}

/**
 * Writes the JSON text of a composition file with the characters that an address keeps as they are.
 */
export async function packComposition(json: string): Promise<string> {
  const compressed = new Blob([json]).stream().pipeThrough(new CompressionStream(FORMAT))
  return toBase64Url(new Uint8Array(await new Response(compressed).arrayBuffer()))
}

/**
 * Reads back the value that packComposition wrote; a text that is damaged, cut or beyond the size gives null.
 */
export async function unpackComposition(packed: string, maxBytes: number): Promise<unknown> {
  try {
    const compressed = new Blob([fromBase64Url(packed)]).stream()
    return JSON.parse(await readText(compressed.pipeThrough(new DecompressionStream(FORMAT)), maxBytes))
  }
  catch {
    return null
  }
}
