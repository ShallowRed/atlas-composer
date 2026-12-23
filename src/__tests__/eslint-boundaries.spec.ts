// @vitest-environment node
import antfu from '@antfu/eslint-config'
import { ESLint } from 'eslint'
import { beforeAll, describe, expect, it } from 'vitest'

const STORAGE_MESSAGE = 'src/services/storage/saved-composition.ts keeps the composition of the editor in the browser storage, src/services/storage/audience-choice.ts the refusal to be counted, src/i18n/index.ts the locale and src/main.ts the debug flag.'
const CORE_STORAGE_MESSAGE = 'src/core/ has no I/O: read the stored value in a store and pass it as an argument.'
const STORAGE_FILES = ['src/services/storage/saved-composition.ts', 'src/services/storage/audience-choice.ts', 'src/i18n/index.ts', 'src/main.ts']
const FETCH_FILES = ['src/services/data/json-file-loader.ts', 'src/services/rendering/basemap-renderer.ts', 'src/services/rendering/elevation-tiles.ts', 'src/services/telemetry/audience-client.ts']
const LAYER_FILES = [
  'src/core/zones/example.ts',
  'src/core/projections/example.ts',
  'src/core/projections/definitions/example.ts',
  'src/services/export/example.ts',
  'src/stores/example.ts',
  'src/composables/useExample.ts',
  'src/components/Example.vue',
  'src/views/ExampleView.vue',
  'src/utils/example.ts',
]

let eslint: ESLint

beforeAll(() => {
  eslint = new ESLint()
})

function source(filePath: string, code: string): string {
  return filePath.endsWith('.vue') ? `<script setup lang="ts">\n${code}\n</script>\n` : `${code}\n`
}

async function messagesOf(filePath: string, code: string, ruleId: string) {
  const [result] = await eslint.lintText(source(filePath, code), { filePath })
  return result!.messages.filter(message => message.ruleId === ruleId).map(({ message }) => message)
}

// The options of a rule for a file, after the configuration of the repository
async function optionsOf(filePath: string, ruleId: string): Promise<unknown[]> {
  const config = await eslint.calculateConfigForFile(filePath)
  const [, ...options] = config!.rules![ruleId] as [unknown, ...unknown[]]
  return options
}

async function antfuOptions(ruleId: string): Promise<unknown[]> {
  const configs = await antfu()
  const [, ...options] = configs.find(config => config.rules?.[ruleId])!.rules![ruleId] as [unknown, ...unknown[]]
  return options
}

describe('browser storage', () => {
  it.each(['src/stores/example.ts', 'src/components/Example.vue', 'src/composables/useExample.ts'])('is refused in %s, with the message that names the service', async (filePath) => {
    expect(await messagesOf(filePath, 'export const locale = localStorage.getItem(\'locale\')', 'no-restricted-globals'))
      .toEqual([`Unexpected use of 'localStorage'. ${STORAGE_MESSAGE}`])
    expect(await messagesOf(filePath, 'export const locale = sessionStorage.getItem(\'locale\')', 'no-restricted-globals'))
      .toEqual([`Unexpected use of 'sessionStorage'. ${STORAGE_MESSAGE}`])
  })

  it('is refused in src/core/, with the message of the domain', async () => {
    expect(await messagesOf('src/core/zones/example.ts', 'export const locale = localStorage.getItem(\'locale\')', 'no-restricted-globals'))
      .toEqual([`Unexpected use of 'localStorage'. ${CORE_STORAGE_MESSAGE}`])
    expect(await messagesOf('src/core/zones/example.ts', 'export const locale = sessionStorage.getItem(\'locale\')', 'no-restricted-globals'))
      .toEqual([`Unexpected use of 'sessionStorage'. ${CORE_STORAGE_MESSAGE}`])
  })

  it.each(STORAGE_FILES)('is accepted in %s, which refuses fetch', async (filePath) => {
    expect(await messagesOf(filePath, 'export const locale = localStorage.getItem(\'locale\') ?? sessionStorage.getItem(\'locale\')', 'no-restricted-globals')).toEqual([])
    expect(await messagesOf(filePath, 'export const response = fetch(\'data.json\')', 'no-restricted-globals')).toHaveLength(1)
  })

  it.each(FETCH_FILES)('is refused in %s, which calls fetch', async (filePath) => {
    expect(await messagesOf(filePath, 'export const response = fetch(\'data.json\')', 'no-restricted-globals')).toEqual([])
    expect(await messagesOf(filePath, 'export const locale = localStorage.getItem(\'locale\')', 'no-restricted-globals'))
      .toEqual([`Unexpected use of 'localStorage'. ${STORAGE_MESSAGE}`])
  })

  it.each(['src/stores/example.ts', ...STORAGE_FILES])('is refused through window or globalThis in %s', async (filePath) => {
    const code = [
      'export const a = window.localStorage',
      'export const b = window.sessionStorage',
      'export const c = globalThis.localStorage',
      'export const d = globalThis.sessionStorage',
    ].join('\n')
    expect(await messagesOf(filePath, code, 'no-restricted-properties')).toEqual([
      `'window.localStorage' is restricted from being used. ${STORAGE_MESSAGE}`,
      `'window.sessionStorage' is restricted from being used. ${STORAGE_MESSAGE}`,
      `'globalThis.localStorage' is restricted from being used. ${STORAGE_MESSAGE}`,
      `'globalThis.sessionStorage' is restricted from being used. ${STORAGE_MESSAGE}`,
    ])
  })

  it.each(LAYER_FILES)('is refused through the storage composables of VueUse in %s', async (filePath) => {
    const code = 'import { useLocalStorage, useSessionStorage, useStorage, useStorageAsync } from \'@vueuse/core\'\n\nexport { useLocalStorage, useSessionStorage, useStorage, useStorageAsync }'
    const messages = await messagesOf(filePath, code, 'no-restricted-imports')

    expect(messages).toHaveLength(4)
    expect(messages.every(message => message.endsWith(STORAGE_MESSAGE))).toBe(true)
  })
})

describe('the pixels of a canvas', () => {
  it.each(['src/services/rendering/elevation-tiles.ts', 'src/components/Example.vue', 'src/core/basemap/example.ts'])('are refused in %s, with the message that names the module of the altitudes', async (filePath) => {
    const messages = await messagesOf(filePath, 'export const read = (context: CanvasRenderingContext2D) => context.getImageData(0, 0, 1, 1)', 'no-restricted-properties')
    expect(messages).toHaveLength(1)
    expect(messages[0]).toContain('src/services/rendering/elevation-tiles.ts')
  })
})

describe('the library of the error reports', () => {
  const STATIC_IMPORT = 'import { captureException } from \'@sentry/browser\'\n\nexport { captureException }'
  const DYNAMIC_IMPORTS = 'export const library = import(\'@sentry/browser\')\nexport const client = import(\'@/services/telemetry/error-client\')'
  const CLIENT_IMPORT = 'import { createErrorClient } from \'@/services/telemetry/error-client\'\n\nexport { createErrorClient }'
  // Each folder that replaces the options of these rules
  const FILES = [...LAYER_FILES, 'src/core/positioning/example.ts', 'src/core/territories/example.ts', 'src/services/telemetry/error-reporting.ts', 'src/main.ts']

  it.each(FILES)('is refused in %s, with its client', async (filePath) => {
    expect(await messagesOf(filePath, STATIC_IMPORT, 'no-restricted-imports')).toHaveLength(1)
    expect(await messagesOf(filePath, DYNAMIC_IMPORTS, 'no-restricted-syntax')).toHaveLength(2)
    expect((await messagesOf(filePath, CLIENT_IMPORT, 'no-restricted-imports')).some(message => message.includes('error-reporting.ts loads this file by import()'))).toBe(true)
  })

  it('is accepted in its client, which keeps the other refusals of the services', async () => {
    const client = 'src/services/telemetry/error-client.ts'
    expect(await messagesOf(client, STATIC_IMPORT, 'no-restricted-imports')).toEqual([])
    expect(await messagesOf(client, 'import { useUIStore } from \'@/stores/ui\'\n\nexport { useUIStore }', 'no-restricted-imports')).toHaveLength(1)
  })
})

describe('the command that composes the GeoJSON export', () => {
  const STATIC_IMPORT = 'import { composeTerritories } from \'@atlas-composer/cli/compose\'\n\nexport { composeTerritories }'
  const DYNAMIC_IMPORTS = 'export const command = import(\'@atlas-composer/cli/compose\')\nexport const service = import(\'@/services/export/geojson-export-service\')'
  const SERVICE_IMPORT = 'import { exportTerritories } from \'@/services/export/geojson-export-service\'\n\nexport { exportTerritories }'
  const FILES = [...LAYER_FILES, 'src/core/positioning/example.ts', 'src/core/territories/example.ts', 'src/services/telemetry/error-client.ts', 'src/main.ts']

  it.each(FILES)('is refused in %s, with its service', async (filePath) => {
    expect(await messagesOf(filePath, STATIC_IMPORT, 'no-restricted-imports')).toHaveLength(1)
    expect(await messagesOf(filePath, DYNAMIC_IMPORTS, 'no-restricted-syntax')).toHaveLength(2)
    expect((await messagesOf(filePath, SERVICE_IMPORT, 'no-restricted-imports')).some(message => message.includes('src/stores/geoData.ts loads this file by import()'))).toBe(true)
  })

  it('is accepted in its service, which keeps the other refusals of the services', async () => {
    const service = 'src/services/export/geojson-export-service.ts'
    expect(await messagesOf(service, STATIC_IMPORT, 'no-restricted-imports')).toEqual([])
    expect(await messagesOf(service, 'import { captureException } from \'@sentry/browser\'\n\nexport { captureException }', 'no-restricted-imports')).toHaveLength(1)
    expect(await messagesOf(service, 'import { useUIStore } from \'@/stores/ui\'\n\nexport { useUIStore }', 'no-restricted-imports')).toHaveLength(1)
  })
})

describe('the copies of the options of @antfu/eslint-config', () => {
  const PROJECT_GLOBALS = new Set(['fetch', 'localStorage', 'sessionStorage'])
  const PROJECT_OBJECTS = new Set(['window', 'globalThis'])
  const PROJECT_PROPERTIES = new Set(['getImageData'])

  it.each([...LAYER_FILES, ...STORAGE_FILES, ...FETCH_FILES])('are in the restricted globals and properties of %s', async (filePath) => {
    const globals = await optionsOf(filePath, 'no-restricted-globals')
    const properties = await optionsOf(filePath, 'no-restricted-properties')

    expect(globals.filter(option => !PROJECT_GLOBALS.has((option as { name: string }).name))).toEqual(await antfuOptions('no-restricted-globals'))
    expect((properties as Array<{ object?: string, property: string }>).filter(({ object, property }) => !PROJECT_OBJECTS.has(object ?? '') && !PROJECT_PROPERTIES.has(property))).toEqual(await antfuOptions('no-restricted-properties'))
  })
})
