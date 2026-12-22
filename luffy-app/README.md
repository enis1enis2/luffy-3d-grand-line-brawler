# Luffy 3D — Grand Line Brawler

This folder (`luffy-app/`) is the canonical source for the game. The root project files only support building and hosting the site.

## Requirements

- Node.js 22 or newer
- A Chromium browser (Edge or Chrome) for the smoke and play tests

## Commands

Run all commands from `luffy-app/`:

| Command | What it does |
| --- | --- |
| `npm install` | Install dependencies (Three.js, TypeScript, Vite) |
| `npm run dev` | Start the local dev server at `http://localhost:5173` |
| `npm run typecheck` | Run TypeScript checks with no output files |
| `npm run build` | Typecheck and build the production site into `dist/` |
| `npm run test:smoke` | Serve `dist/` and check boot, title, Islands 1–6, touch layout, and console errors |
| `npm run test:play` | Run the 21-scenario scripted play test (about 8–10 minutes) |
| `npm run test:play -- --only=20` | Run only the dispose cleanup browser check |
| `npm run test:perf` | Benchmark real GPU or phone-emulated performance and save `test-artifacts/perf-results.json` |

CI runs from the repository root workflow `.github/workflows/ci.yml` on Node 22 and uses `luffy-app/` as its working directory.

Run `npm run build` before either test. The play test writes screenshots and `results.json` to `test-artifacts/` (ignored by git). Set `BROWSER_PATH` if Edge or Chrome is in a non-standard location.

## Source layout

- `src/Game.ts` — game loop, island flow, and wiring between systems
- `src/core/` — camera, input, and game loop
- `src/entities/` — player, enemies, bosses, projectiles, pickups
- `src/levels/` — island JSON files and arena builder
- `src/systems/` — combat, encounters, progression, saves, audio, disposal
- `src/ui/` — HUD, touch controls, debug overlay, HUD snapshot builder
- `src/voyage/` — ship, ocean, and voyage sequence
- `src/test/testHooks.ts` — dev-only test hooks (`?debug=1`); stripped from production builds

## Testing and debug mode

Use `http://localhost:5173/?debug=1` to show FPS, AI state, enemy health, and gear lockout. The production build does not contain `window.__luffyTest`.

Scenario 20 starts a final voyage ending, then calls `Game.dispose()` twice from the browser test hook. It checks that the canvas, HUD, touch controls, voyage overlay, game loop, music timer, final-return timer, audio context, scene children, and input/canvas/resize listeners are removed with no console errors.

Scenario 21 checks the quality setting in the browser: High uses 2048 shadows and full effects, Medium uses 1024 shadows and fewer effects, and Low turns shadows off, reduces the canvas resolution to 0.75x, and cuts particle bursts. The setting is saved across reloads. It also slows the browser with CPU throttling to confirm Auto lowers the quality level under low FPS.

## Performance and quality

The title and pause menus have a **Quality** button. It cycles through Auto, High, Medium, and Low and saves the choice in localStorage. Auto picks a starting level from device hints and lowers the level one step if gameplay stays below 28 FPS.

| Level | Resolution cap | Shadows | Effects |
| --- | --- | --- | --- |
| High | device pixel ratio up to 2 | 2048 map | full particles, ocean, foam, gulls |
| Medium | device pixel ratio up to 1.25 | 1024 map | 55% particles, half ocean foam, reduced bow spray/gulls |
| Low | device pixel ratio up to 0.75 | off | 25% particles, static ocean, minimal foam/gulls |

`npm run test:perf` runs a `desktop` profile (1280x720) and a `phone` emulation profile (390x844, DPR 3, 4x CPU slowdown). It uses real GPU flags by default; pass `--mode=software` for SwiftShader. The script records the WebGL renderer string so software fallback is visible. A physical phone is not used.

## Publishing

The hosting setup uses two build folders at the repository root:

1. Run `npm run build` in `luffy-app/`.
2. Copy `luffy-app/dist/*` into the root `dist/` folder.
3. Copy the same files into `freebuff-sites-build/assets/`.

The deploy manifest is `freebuff-sites-build/manifest.json` with `freebuff-sites-build/worker.js`. Site details are in `deploy-manifest.json` and `site.json`.

Live site: https://luffy-3d.freebuff.site
Preview: https://luffy-3d-uly7fd-preview.freebuff.site

## Notes

- Balance and behavior decisions are marked with `// DECISION:` comments.
- `CHANGELOG-NEXT.md` records v2 and v3 verification evidence and known gaps.
