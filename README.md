# Luffy 3D workspace

The game source lives in [`luffy-app/`](luffy-app/README.md). Treat that folder as the single source of truth.

## Root files

- `luffy-app/` — canonical source, tests, and production build output (`luffy-app/dist/`).
- `dist/` — deployable copy of the latest `luffy-app/dist/` build.
- `freebuff-sites-build/` — hosting worker, manifest, and the copy of the built site in `assets/`.
- `package.json`, `vite.config.ts`, `tsconfig.json` — root build wiring for hosting. `vite.config.ts` points at `luffy-app/` and writes to `dist/`.
- `index.html` — root shim present for static-host detection; Vite ignores it (`root: 'luffy-app'`) and builds from `luffy-app/index.html` instead.
- `archive/root-prototype/` — old root prototype (`src/` and `index.html`) kept for reference only. Do not edit it.

## Rules

- Make code changes in `luffy-app/`, not in `archive/`.
- Do not edit generated folders `dist/` or `freebuff-sites-build/` by hand; rebuild from `luffy-app/` and copy the output as described in `luffy-app/README.md`.
- Run `npm run typecheck`, `npm run build`, and `npm run test:smoke` from `luffy-app/` before publishing.
