import antfu from '@antfu/eslint-config'

// Architecture boundaries (docs/architecture.md). A later block replaces the options of an
// earlier one for the same rule, so each folder lists all its restrictions.
// A `**/` pattern matches the alias `@/` and the relative paths alike.
function folders(...names) {
  return names.flatMap(name => [`**/${name}`, `**/${name}/*`])
}

const AJV = {
  group: ['ajv', 'ajv/*', 'ajv-formats'],
  message: 'Composite configurations are validated by validateConfig of @atlas-composer/specification.',
}

const UI = {
  group: folders('components', 'views', 'composables'),
  message: 'Components, views and composables are the interface: pass the value they need as an argument, or move the logic to src/core/ or a store action.',
}

const LOCALE_FROM_IO = {
  group: [...folders('i18n'), 'vue-i18n'],
  message: 'Services receive the locale as an argument from a store action.',
}

const STORES_FROM_IO = {
  group: [...folders('stores'), 'pinia'],
  message: 'Services hold no application state: the use case that reads or writes a store is an action of src/stores/, which passes the values to the service. Shared types go to src/types/.',
}

const CORE_RESTRICTIONS = [
  AJV,
  UI,
  {
    group: [...folders('stores', 'i18n'), 'pinia', 'vue', 'vue-i18n'],
    message: 'src/core/ is the framework-free domain: a store or a component passes reactive state and translations as arguments.',
  },
  {
    group: folders('services'),
    message: 'src/core/ has no I/O: a service in src/services/ loads or renders, and calls src/core/.',
  },
]

const PROJECTION_LIBRARIES = {
  group: ['d3-geo-projection'],
  message: 'Each definition of src/core/projections/definitions/ holds the function that creates its projection.',
}

const COMPOSITE_PROJECTIONS_LIBRARY = {
  group: ['d3-composite-projections', 'd3-composite-projections/*'],
  message: 'The site draws each composite from the territories of its preset with CompositeProjection, and the composite-custom presets carry the layouts of d3-composite-projections (docs/contributing.md): the library is no dependency of the site.',
}

const ERROR_LIBRARY_MESSAGE = 'src/services/telemetry/error-client.ts is the only file that imports the library of the error reports: report an error through the telemetry store.'
const ERROR_LIBRARY = [
  { group: ['@sentry/*'], message: ERROR_LIBRARY_MESSAGE },
  {
    group: ['**/error-client'],
    message: 'src/services/telemetry/error-reporting.ts loads this file by import() at the first error: a static import puts its library in the first load of the site.',
  },
]
const ERROR_LIBRARY_LOAD = { selector: 'ImportExpression[source.value=/^@sentry|error-client(\\.ts)?$/]', message: `${ERROR_LIBRARY_MESSAGE} src/services/telemetry/error-reporting.ts is the only file that loads this client, after its sorting and its limit.` }

const COMPOSE_LIBRARY_MESSAGE = 'src/services/export/geojson-export-service.ts is the only file that imports the command: export the territories through exportGeoJson of src/stores/geoData.ts.'
const COMPOSE_LIBRARY = [
  { group: ['@atlas-composer/cli', '@atlas-composer/cli/*'], message: COMPOSE_LIBRARY_MESSAGE },
  {
    group: ['**/geojson-export-service'],
    message: 'src/stores/geoData.ts loads this file by import() at an export: a static import puts the command in the first load of the site.',
  },
]
const COMPOSE_LIBRARY_LOAD = { selector: 'ImportExpression[source.value=/^@atlas-composer\\/cli|geojson-export-service(\\.ts)?$/]', message: `${COMPOSE_LIBRARY_MESSAGE} This action is the only one that loads this service.` }

// The libraries that load after the first display, each through one file
const LATER_LIBRARIES = [...ERROR_LIBRARY, ...COMPOSE_LIBRARY]
const LATER_LOADS = [ERROR_LIBRARY_LOAD, COMPOSE_LIBRARY_LOAD]

const ATLASES_FROM_PROJECTIONS = {
  group: folders('atlases'),
  message: 'A caller passes the projections that an atlas recommends through ProjectionFilterContext.recommended.',
}

const SERVICES_FROM_UI = {
  group: folders('services'),
  message: 'Components reach services through a store action, and rendering through a composable of src/composables/.',
}

const SERVICES_FROM_COMPOSABLES = {
  regex: '^(?:@|\\.{1,2})/(?:[^/]+/)*services/(?!rendering/)',
  message: 'Composables call src/services/rendering/ only: reach the other services through a store action.',
}

const COMPOSITE_TERRITORIES_IN_SERVICES = {
  regex: '^(?:@/types(?:/composite)?|(?:\\.{1,2}/)+(?:[^/]+/)*types(?:/composite)?)$',
  importNames: ['CompositeTerritories'],
  message: 'Composite entries come from the entries store, through EntryProvider (src/types/territory.ts).',
}

// Options of @antfu/eslint-config for these rules
const ANTFU_GLOBALS = [
  { name: 'global', message: 'Use `globalThis` instead.' },
  { name: 'self', message: 'Use `globalThis` instead.' },
]
const ANTFU_PROPERTIES = [
  { property: '__proto__', message: 'Use `Object.getPrototypeOf` or `Object.setPrototypeOf` instead.' },
  { property: '__defineGetter__', message: 'Use `Object.defineProperty` instead.' },
  { property: '__defineSetter__', message: 'Use `Object.defineProperty` instead.' },
  { property: '__lookupGetter__', message: 'Use `Object.getOwnPropertyDescriptor` instead.' },
  { property: '__lookupSetter__', message: 'Use `Object.getOwnPropertyDescriptor` instead.' },
]

const FETCH_FILES = ['src/services/data/json-file-loader.ts', 'src/services/rendering/basemap-renderer.ts', 'src/services/rendering/elevation-tiles.ts', 'src/services/telemetry/audience-client.ts']
const FETCH_GLOBAL = { name: 'fetch', message: 'src/services/data/json-file-loader.ts reads the JSON files of the site, src/services/rendering/basemap-renderer.ts and elevation-tiles.ts of the same folder the tiles of the basemap, and src/services/telemetry/audience-client.ts sends the audience events.' }

const STORAGE_FILES = ['src/services/storage/saved-composition.ts', 'src/services/storage/audience-choice.ts', 'src/i18n/index.ts', 'src/main.ts']
const STORAGE_MESSAGE = 'src/services/storage/saved-composition.ts keeps the composition of the editor in the browser storage, src/services/storage/audience-choice.ts the refusal to be counted, src/i18n/index.ts the locale and src/main.ts the debug flag.'
const STORAGE_GLOBALS = ['localStorage', 'sessionStorage'].map(name => ({ name, message: STORAGE_MESSAGE }))
const STORAGE_PROPERTIES = ['window', 'globalThis'].flatMap(object => ['localStorage', 'sessionStorage'].map(property => ({ object, property, message: STORAGE_MESSAGE })))
const CANVAS_PIXELS = {
  property: 'getImageData',
  message: 'A browser that resists fingerprinting adds noise to the pixels read from a canvas: src/services/rendering/elevation-tiles.ts reads the altitudes of a tile without a canvas.',
}

const STORAGE_COMPOSABLES = {
  name: '@vueuse/core',
  importNames: ['useStorage', 'useLocalStorage', 'useSessionStorage', 'useStorageAsync'],
  message: STORAGE_MESSAGE,
}

const CORE_STORAGE_MESSAGE = 'src/core/ has no I/O: read the stored value in a store and pass it as an argument.'
const CORE_GLOBALS = [
  ...ANTFU_GLOBALS,
  { name: 'fetch', message: 'src/core/ has no I/O: load the data in src/services/ and pass it as an argument.' },
  { name: 'localStorage', message: CORE_STORAGE_MESSAGE },
  { name: 'sessionStorage', message: CORE_STORAGE_MESSAGE },
]

// Options of @antfu/eslint-config for these rules
const ANTFU_RESTRICTED_SYNTAX = ['TSEnumDeclaration[const=true]', 'TSExportAssignment']
const ANTFU_VUE_RESTRICTED_SYNTAX = ['DebuggerStatement', 'LabeledStatement', 'WithStatement']

const RESULT_FIELDS_MESSAGE = 'A failure is a Result of src/core/types/result.ts: read ok, value and error.'
const RESULT_FIELDS = [
  'MemberExpression[property.name=/^(success|isValid)$/]',
  'TSPropertySignature[key.name=/^(success|isValid)$/]',
  'PropertyDefinition[key.name=/^(success|isValid)$/]',
  'Property[key.name=\'isValid\']',
  'Property[key.value=/^(success|isValid)$/]',
  'Property[key.name=\'success\']:not([value.value=type(string)])',
].map(selector => ({ selector, message: RESULT_FIELDS_MESSAGE }))

const DEPRECATED_POSITIONING_KEYS = /focusLongitude|focusLatitude|rotateGamma/.source
const DEPRECATED_POSITIONING_MESSAGE = 'Positioning is stored as d3 parameters (rotate, center); deprecated forms are converted in src/core/positioning/.'
const DEPRECATED_POSITIONING = [
  `Identifier[name=/${DEPRECATED_POSITIONING_KEYS}/]`,
  `Literal[value=/${DEPRECATED_POSITIONING_KEYS}/]`,
  `TemplateElement[value.raw=/${DEPRECATED_POSITIONING_KEYS}/]`,
].map(selector => ({ selector, message: DEPRECATED_POSITIONING_MESSAGE }))

const DEFAULT_REFERENCE_SCALE = {
  selector: 'Literal[value=2700]',
  message: 'The default reference scale is DEFAULT_REFERENCE_SCALE of @atlas-composer/specification.',
}

const SELECTION_WRITES = [
  'AssignmentExpression[left.property.name=\'selectedAtlasId\']',
  'VAttribute[directive=true][key.name.name=\'model\'] MemberExpression[property.name=\'selectedAtlasId\']',
].map(selector => ({
  selector,
  message: 'The atlas changes through selectAtlas and openFreeWorld of src/stores/composition.ts.',
}))

const MERCATOR_LITERAL = {
  selector: 'Literal[value=\'mercator\']',
  message: 'The fallback projection is FALLBACK_PROJECTION_ID of src/core/projections/defaults.ts.',
}

const ZONE_CODE_LITERAL = [
  'Literal[value=/^ZZ/]',
  'TemplateElement[value.raw=/^ZZ/]',
].map(selector => ({ selector, message: 'A zone code comes from nextZoneCode and isZoneCode of src/core/zones/.' }))

const FIT_CALLS = {
  selector: 'CallExpression[callee.property.name=/^(fitExtent|fitSize|fitWidth|fitHeight)$/]',
  message: 'A territory is fitted to a zone by fitTerritory of src/core/positioning/fit.ts.',
}

const LITERAL_FALLBACK = 'LogicalExpression[operator=/^(\\?\\?|\\|\\|)$/][right.type=/^(Literal|ArrayExpression|UnaryExpression)$/][right.raw!=\'null\']'
const PARAMETER_KEYS = '/^(translateOffset|scaleMultiplier|parallels|clipAngle|precision|pixelClipExtent)$/'
const TUPLE_PARAMETER_KEYS = '/^(translateOffset|parallels)$/'

// A parameter read as x.key, x?.key or (x.key as T), then an element read as x.key?.[0] or x.key[0]
const PARAMETER_DEFAULT_LITERALS = [
  `${LITERAL_FALLBACK}[left.property.name=${PARAMETER_KEYS}]`,
  `${LITERAL_FALLBACK}[left.expression.property.name=${PARAMETER_KEYS}]`,
  `${LITERAL_FALLBACK}[left.expression.object.property.name=${TUPLE_PARAMETER_KEYS}]`,
  `${LITERAL_FALLBACK}[left.object.property.name=${TUPLE_PARAMETER_KEYS}]`,
].map(selector => ({ selector, message: 'The default value of a parameter comes from parameterRegistry.getDefaultValue of src/core/parameters/parameter-registry.ts.' }))

const PARALLELS_LITERALS = [
  'Property[key.name=\'parallels\'][value.type=\'ArrayExpression\']',
  'Property[key.name=\'parallels\'][value.type=\'TSAsExpression\'][value.expression.type=\'ArrayExpression\']',
].map(selector => ({ selector, message: 'The default value of a parameter comes from parameterRegistry.getDefaultValue of src/core/parameters/parameter-registry.ts, imported from @/core/parameters.' }))

const PRESET_COMPARISON = {
  selector: 'Identifier[name=/^(areValuesEqual|areParametersEqual|toRaw)$/]',
  message: 'The comparison with the preset values is a function of src/stores/presetDefaults.ts.',
}

const CARTOGRAPHER_DATA = {
  selector: 'MemberExpression[property.name=\'geoData\']:not([object.name=\'props\'])',
  message: 'The geographic data of the cartographer is read by an action of the geoData store.',
}

export default antfu({
  ignores: [
    'src/public/data',
    'src/public/examples',
    // Written by pnpm geodata:departments
    'src/public/france-departments.json',
    // Written by pnpm geodata:coastlines, one territory per line
    'configs/coastlines.json',
    // Written by pnpm geodata:un-borders, one line per area
    'configs/un-borders.json',
    // Code blocks in docs/ are excerpts, not compiled sources
    'docs/**/*.md',
    // Generated from the schema by the build of the specification
    'packages/specification/src/generated',
  ],

  rules: {
    'no-console': 'off',
    'no-debugger': 'off',
    'eslint-comments/no-unlimited-disable': 'off',
    'ts/ban-ts-comment': 'off',
    // reasonable-newline splits every list holding a call or a nested object onto several lines; yaml-enforce-settings requires shellEmulator, trustPolicy and minimumReleaseAgeExcludePrune in pnpm-workspace.yaml
    'antfu/reasonable-newline': 'off',
    'pnpm/yaml-enforce-settings': 'off',
  },
}, {
  files: ['**/*.vue'],
  rules: {
    'vue/max-attributes-per-line': [
      'error',
      {
        singleline: {
          max: 1,
        },
        multiline: {
          max: 1,
        },
      },
    ],
  },
}, {
  files: ['src/**'],
  rules: {
    'no-restricted-imports': ['error', { patterns: [COMPOSITE_PROJECTIONS_LIBRARY] }],
  },
}, {
  files: ['src/**'],
  ignores: ['**/__tests__/**'],
  rules: {
    'no-restricted-imports': ['error', { paths: [STORAGE_COMPOSABLES], patterns: [AJV, COMPOSITE_PROJECTIONS_LIBRARY, ...LATER_LIBRARIES] }],
  },
}, {
  files: ['packages/*/src/**'],
  ignores: ['**/__tests__/**'],
  rules: {
    'no-restricted-imports': ['error', { patterns: [AJV] }],
  },
}, {
  files: ['src/**'],
  ignores: ['**/__tests__/**', ...FETCH_FILES, ...STORAGE_FILES],
  rules: {
    'no-restricted-globals': ['error', ...ANTFU_GLOBALS, FETCH_GLOBAL, ...STORAGE_GLOBALS],
  },
}, {
  files: FETCH_FILES,
  rules: {
    'no-restricted-globals': ['error', ...ANTFU_GLOBALS, ...STORAGE_GLOBALS],
  },
}, {
  files: STORAGE_FILES,
  rules: {
    'no-restricted-globals': ['error', ...ANTFU_GLOBALS, FETCH_GLOBAL],
  },
}, {
  files: ['src/**'],
  ignores: ['**/__tests__/**'],
  rules: {
    'no-restricted-properties': ['error', ...ANTFU_PROPERTIES, ...STORAGE_PROPERTIES, CANVAS_PIXELS],
  },
}, {
  files: ['src/core/**'],
  ignores: ['**/__tests__/**'],
  rules: {
    'no-restricted-imports': ['error', { paths: [STORAGE_COMPOSABLES], patterns: [...CORE_RESTRICTIONS, PROJECTION_LIBRARIES, COMPOSITE_PROJECTIONS_LIBRARY, ...LATER_LIBRARIES] }],
    'no-restricted-globals': ['error', ...CORE_GLOBALS],
  },
}, {
  files: ['src/core/projections/**'],
  ignores: ['**/__tests__/**'],
  rules: {
    'no-restricted-imports': ['error', { paths: [STORAGE_COMPOSABLES], patterns: [...CORE_RESTRICTIONS, PROJECTION_LIBRARIES, COMPOSITE_PROJECTIONS_LIBRARY, ...LATER_LIBRARIES, ATLASES_FROM_PROJECTIONS] }],
  },
}, {
  files: ['src/core/projections/definitions/**'],
  ignores: ['**/__tests__/**'],
  rules: {
    'no-restricted-imports': ['error', { paths: [STORAGE_COMPOSABLES], patterns: [...CORE_RESTRICTIONS, COMPOSITE_PROJECTIONS_LIBRARY, ...LATER_LIBRARIES, ATLASES_FROM_PROJECTIONS] }],
  },
}, {
  files: ['src/services/**'],
  ignores: ['**/__tests__/**'],
  rules: {
    'no-restricted-imports': ['error', { paths: [STORAGE_COMPOSABLES], patterns: [AJV, UI, STORES_FROM_IO, LOCALE_FROM_IO, PROJECTION_LIBRARIES, COMPOSITE_PROJECTIONS_LIBRARY, ...LATER_LIBRARIES, COMPOSITE_TERRITORIES_IN_SERVICES] }],
  },
}, {
  // The list of the services, without the refusal of the library that this file imports
  files: ['src/services/telemetry/error-client.ts'],
  rules: {
    'no-restricted-imports': ['error', { paths: [STORAGE_COMPOSABLES], patterns: [AJV, UI, STORES_FROM_IO, LOCALE_FROM_IO, PROJECTION_LIBRARIES, COMPOSITE_PROJECTIONS_LIBRARY, ...COMPOSE_LIBRARY, COMPOSITE_TERRITORIES_IN_SERVICES] }],
  },
}, {
  // The list of the services, without the refusal of the command that this file imports
  files: ['src/services/export/geojson-export-service.ts'],
  rules: {
    'no-restricted-imports': ['error', { paths: [STORAGE_COMPOSABLES], patterns: [AJV, UI, STORES_FROM_IO, LOCALE_FROM_IO, PROJECTION_LIBRARIES, COMPOSITE_PROJECTIONS_LIBRARY, ...ERROR_LIBRARY, COMPOSITE_TERRITORIES_IN_SERVICES] }],
  },
}, {
  files: ['src/stores/**'],
  ignores: ['**/__tests__/**'],
  rules: {
    'no-restricted-imports': ['error', { paths: [STORAGE_COMPOSABLES], patterns: [AJV, UI, PROJECTION_LIBRARIES, COMPOSITE_PROJECTIONS_LIBRARY, ...LATER_LIBRARIES] }],
  },
}, {
  files: ['src/composables/**'],
  ignores: ['**/__tests__/**'],
  rules: {
    'no-restricted-imports': ['error', { paths: [STORAGE_COMPOSABLES], patterns: [
      AJV,
      { group: folders('components', 'views'), message: UI.message },
      SERVICES_FROM_COMPOSABLES,
      PROJECTION_LIBRARIES,
      COMPOSITE_PROJECTIONS_LIBRARY,
      ...LATER_LIBRARIES,
    ] }],
  },
}, {
  files: ['src/components/**', 'src/views/**'],
  ignores: ['**/__tests__/**'],
  rules: {
    'no-restricted-imports': ['error', { paths: [STORAGE_COMPOSABLES], patterns: [AJV, SERVICES_FROM_UI, PROJECTION_LIBRARIES, COMPOSITE_PROJECTIONS_LIBRARY, ...LATER_LIBRARIES] }],
  },
}, {
  files: ['src/**/*.ts', 'src/**/*.vue'],
  ignores: ['src/core/positioning/**', '**/__tests__/**', '**/*.d.ts'],
  rules: {
    'no-restricted-syntax': ['error', ...ANTFU_RESTRICTED_SYNTAX, ...LATER_LOADS, ...DEPRECATED_POSITIONING, DEFAULT_REFERENCE_SCALE, MERCATOR_LITERAL, ...PARAMETER_DEFAULT_LITERALS, ...RESULT_FIELDS, ...ZONE_CODE_LITERAL],
    'vue/no-restricted-syntax': ['error', ...ANTFU_VUE_RESTRICTED_SYNTAX, ...DEPRECATED_POSITIONING, DEFAULT_REFERENCE_SCALE, MERCATOR_LITERAL, ...PARAMETER_DEFAULT_LITERALS, ...RESULT_FIELDS, ...ZONE_CODE_LITERAL],
  },
}, {
  // The zones module writes the zone codes: the list of the block above, without the rule on their literals
  files: ['src/core/zones/**'],
  ignores: ['**/__tests__/**'],
  rules: {
    'no-restricted-syntax': ['error', ...ANTFU_RESTRICTED_SYNTAX, ...LATER_LOADS, ...DEPRECATED_POSITIONING, DEFAULT_REFERENCE_SCALE, MERCATOR_LITERAL, ...PARAMETER_DEFAULT_LITERALS, ...RESULT_FIELDS],
  },
}, {
  files: ['src/core/territories/**', 'src/stores/**'],
  ignores: ['**/__tests__/**'],
  rules: {
    'no-restricted-syntax': ['error', ...ANTFU_RESTRICTED_SYNTAX, ...LATER_LOADS, ...DEPRECATED_POSITIONING, DEFAULT_REFERENCE_SCALE, MERCATOR_LITERAL, ...PARAMETER_DEFAULT_LITERALS, ...RESULT_FIELDS, ...ZONE_CODE_LITERAL, FIT_CALLS],
  },
}, {
  files: ['src/core/positioning/**'],
  ignores: ['**/__tests__/**'],
  rules: {
    'no-restricted-syntax': ['error', ...ANTFU_RESTRICTED_SYNTAX, ...LATER_LOADS, ...PARAMETER_DEFAULT_LITERALS, ...RESULT_FIELDS, ...ZONE_CODE_LITERAL],
  },
}, {
  files: ['src/composables/**', 'src/components/**', 'src/views/**'],
  ignores: ['**/__tests__/**', '**/*.d.ts'],
  rules: {
    'no-restricted-syntax': ['error', ...ANTFU_RESTRICTED_SYNTAX, ...LATER_LOADS, ...DEPRECATED_POSITIONING, DEFAULT_REFERENCE_SCALE, CARTOGRAPHER_DATA, ...SELECTION_WRITES, MERCATOR_LITERAL, ...PARAMETER_DEFAULT_LITERALS, ...RESULT_FIELDS, ...ZONE_CODE_LITERAL, PRESET_COMPARISON, FIT_CALLS],
    'vue/no-restricted-syntax': ['error', ...ANTFU_VUE_RESTRICTED_SYNTAX, ...DEPRECATED_POSITIONING, DEFAULT_REFERENCE_SCALE, CARTOGRAPHER_DATA, ...SELECTION_WRITES, MERCATOR_LITERAL, ...PARAMETER_DEFAULT_LITERALS, ...RESULT_FIELDS, ...ZONE_CODE_LITERAL, FIT_CALLS],
  },
}, {
  files: ['src/core/projections/**'],
  ignores: ['**/__tests__/**'],
  rules: {
    'no-restricted-syntax': ['error', ...ANTFU_RESTRICTED_SYNTAX, ...LATER_LOADS, ...DEPRECATED_POSITIONING, DEFAULT_REFERENCE_SCALE, ...PARAMETER_DEFAULT_LITERALS, ...RESULT_FIELDS, ...ZONE_CODE_LITERAL, ...PARALLELS_LITERALS],
  },
}, {
  files: ['packages/projection-loader/src/**'],
  rules: {
    'no-restricted-syntax': ['error', ...ANTFU_RESTRICTED_SYNTAX, DEFAULT_REFERENCE_SCALE],
  },
})
