# Luffy 3D — Grand Line Brawler

Canonical source for the Luffy 3D game (Vite + TypeScript + Three.js single-page game), including FATİH Project / Vestel SmartBoard support.

## Requirements

- Node.js 22 or newer
- A Chromium browser (Edge or Chrome) for the smoke and play tests

## Commands

Run all commands from the repository root:

| Command | What it does |
| --- | --- |
| `npm install` | Install dependencies (Three.js, TypeScript, Vite) |
| `npm run dev` | Start the local dev server at `http://localhost:5173` |
| `npm run typecheck` | Run TypeScript checks with no output files |
| `npm run build` | Typecheck and build the production site into `dist/` |
| `npm run test:smoke` | Serve `dist/` and check boot, title, Islands 1–6, touch layout, and console errors |
| `npm run test:play` | Run the 21-scenario scripted play test (about 8–10 minutes) |
| `npm run test:perf` | Benchmark real GPU or phone-emulated performance |

CI runs from the repository root workflow `.github/workflows/ci.yml` on Node 22.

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

## FATİH SmartBoard support

First-class support for Turkish public school interactive whiteboards (65"–86" IR multi-touch, 1080p/4K UHD, Core i3 + 4 GB RAM baseline, Pardus ETAP / Windows):

- Unified Pointer Events (`pointerdown`/`move`/`up`/`cancel`/`leave`) with `pointerId` Map for 10+ simultaneous touch pointers
- Virtual joystick + action buttons usable simultaneously (stick + attack at the same time)
- `touch-action: none` / `user-select: none` on the canvas to prevent browser scroll/zoom/select
- ≥44 px hit targets on all touch buttons (stick 104px, buttons 44–64px)
- `clamp()` typography with 1080p (`min-width:1080px`) and 4K (`min-width:2160px`) breakpoints
- 4K DPR capped at 1.5 to protect integrated graphics fill-rate
- Low-quality ocean vertex grid (28×28) with normals skipped on low quality
- `lang="tr"` and kiosk viewport meta (`user-scalable=no`, `maximum-scale=1.0`, `viewport-fit=cover`)
- Auto-show touch UI on coarse-pointer devices; mouse/keyboard retained unchanged

## Testing and debug mode

Use `http://localhost:5173/?debug=1` to show FPS, AI state, enemy health, and gear lockout. The production build does not contain `window.__luffyTest`.

## Publishing

The hosting setup uses two build folders at the repository root:

1. Run `npm run build`.
2. Copy `dist/*` into `freebuff-sites-build/assets/`.

The deploy manifest is `freebuff-sites-build/manifest.json` with `freebuff-sites-build/worker.js`. Site details are in `deploy-manifest.json` and `site.json`.

Live site: https://luffy-3d.freebuff.site
Preview: https://luffy-3d-uly7fd-preview.freebuff.site

## Notes

- Balance and behavior decisions are marked with `// DECISION:` comments.
- `CHANGELOG-NEXT.md` records v2 and v3 verification evidence and known gaps.
