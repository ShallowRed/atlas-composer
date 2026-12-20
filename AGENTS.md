# Atlas Composer

Coding agents working in this repository follow the project documentation before editing code:

- [docs/architecture.md](docs/architecture.md): framing, layer boundaries, error handling, interface conventions, workspace packages and invariants.
- [docs/development.md](docs/development.md): toolchain, checks, GIS tests, releases and dependency trust policy.
- [docs/contributing.md](docs/contributing.md): schemas, atlases, presets, projections and geodata scripts.

## Rules

- Follow the "Framing" section of [docs/architecture.md](docs/architecture.md) when trading off architecture characteristics.
- Keep the ESLint boundary rules in `eslint.config.js`: when a rule reports a violation, move the code to the layer it requires.
