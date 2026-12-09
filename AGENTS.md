# Atlas Composer

Instructions for coding agents working in this repository.

The section "Framing" of [docs/architecture.md](docs/architecture.md) gives the architecture characteristics of the project and the priorities of each of its parts; a change that trades one characteristic against another follows it.

## Toolchain

Node is pinned in `.node-version`, which mise and the CI read, and pnpm in the `packageManager` field of `package.json`, through corepack. `pnpm-workspace.yaml` sets `trustPolicy: no-downgrade`: an install fails with `ERR_PNPM_TRUST_DOWNGRADE` when a version has weaker publication evidence than an earlier version of the same package. When an install fails this way, a maintainer compares the releases of the package before adding the version to `trustPolicyExclude`. The CI (`.github/workflows/check.yml`) runs `pnpm check`, then `pnpm audit --prod --audit-level=moderate`, which fails on an advisory of moderate or higher severity against a production dependency. `pnpm check` builds the packages, measures the loader bundle against its size limit (`pnpm check:size`) and type-checks each packed package installed alone (`pnpm check:packages`), compares `types/atlas-registry.ts` and `types/atlas-config.ts` with the types generated from the registry schema and from the atlas schema (`pnpm check:generated-types`), then runs the lint, the type check, the search for unused files, exports and dependencies and for import cycles (`pnpm check:dead-code`, knip, configured in `knip.jsonc`), the tests and `pnpm geodata:validate --all`. The deploy and release workflows call `check.yml` first, so an advisory against a production dependency also stops a deployment and a release. `.github/workflows/gis.yml` runs `scripts/check-gis.sh` on the geometries that `@atlas-composer/cli` writes, and compares with `cct` the PROJ pipelines of `describeComposite` with the d3 sub-projections: [docs/development.md](docs/development.md) describes these checks.

## Boundaries

The code keeps these boundaries, and `eslint.config.js` checks them with messages that name the place a change belongs. When a rule fires, move the code there; keep the rule.

- `src/core/` is the domain, without framework or I/O: registries of atlases, projections and parameters, projection definitions, positioning, conversion of presets. It imports neither Vue, vue-i18n, Pinia, the stores, the services nor the interface code, and calls neither `fetch` nor `localStorage`.
- `src/services/` does the I/O: loading the configurations and the geographic data, d3 rendering, files. It imports neither Pinia, the stores, `src/i18n/`, vue-i18n nor the interface code: a store action passes the locale as an argument. `JsonFileLoader` is the only reader of the JSON files of the site.
- `src/stores/` holds the state and the use cases, as store actions. It imports no interface code, and reads the locale from `src/i18n/`. A use case that writes several stores is an action of `src/stores/composition.ts`, which imports the other stores: a store that imports it forms a cycle, which `pnpm check:dead-code` refuses.
- `src/composables/` holds the interface logic and calls `src/services/rendering/` only.
- `src/components/` and `src/views/` render the DOM and import no service.

The tests in `__tests__/` folders combine these layers and stay outside the rules.

## Errors

An expected failure, which a file, the network or an imported value can produce, goes through `Result<T, E>` of `src/core/types/result.ts` with a typed error of `src/core/types/errors.ts`, and `useErrorMessage` translates it where the interface shows it. A programming error, a state that the code excludes by construction, throws an `Error`. A `catch` converts an exception of a browser or library API, ignores an unreadable value of the URL, or bounds a use case. `eslint.config.js` refuses the `success` and `isValid` fields.

## Configurations

`configs/` holds the atlases, the registry and the presets. `pnpm geodata:validate --all` validates `configs/atlas-registry.json` against `configs/schemas/atlas-registry.schema.json`, checks that each of its preset paths exists, and validates each preset against the specification. `types/atlas-registry.ts` is generated from `configs/schemas/atlas-registry.schema.json`, and `types/atlas-config.ts` from `configs/schemas/atlas.schema.json`: after a change to one of these schemas, run `pnpm generate:types`.

## Interface

The interface uses the components of daisyUI 5 first, then the utilities of Tailwind, with the color tokens of daisyUI. `src/styles.css` loads every theme of daisyUI, and each theme sets its own border width, depth and radii (`--border`, `--depth`, `--radius-box`, `--radius-field`). A border, a radius or a shadow comes from a component of daisyUI or from a utility bound to these variables (`border-(length:--border)`, `rounded-box`, `rounded-field`): a fixed value (`border`, `border-2`, `rounded-lg`, `shadow-md`) follows one theme only.

- The page is `bg-base-200`. A block on the page is a surface, a `card card-border bg-base-100`, and `src/styles.css` sets the border color of `card-border` and of `card-dash`. The header is `bg-base-100` with a bottom border, the footer `bg-base-100` with a top border. In the editor, the map and the panel share one surface under the tabs of the steps. Inside a surface, a block has neither border nor shadow, except a drop zone, a `card card-dash`: a group of fields is a `fieldset` with a `fieldset-legend`, rows are a `list` of `list-row`, an aside is `bg-base-200 rounded-box`. Above the page, a `modal-box` carries the shadow that daisyUI draws, and a `dropdown-content` the `shadow-sm` that the examples of daisyUI give it.
- The steps of the editor are `tabs tabs-lift`. A choice among a few in a bar inside a surface is `tabs tabs-box tabs-sm`. The current entry of a list or of a navigation is an item of a `menu` with `aria-current`, which daisyUI marks without a class, with the fill that `src/styles.css` sets, stronger than the fill of a hovered entry. An on or off setting is a `toggle`, a box to tick a `checkbox`, and a button that keeps a state a `btn` with `aria-pressed`.
- A plain action is a `btn`, the main action of a screen or of a dialog a `btn-primary`, a cancellation or an action in a row a `btn-ghost`.
