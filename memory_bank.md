# Memory Bank — Luffy 3D Game Web

## Project Overview
- **Name:** Luffy 3D — Grand Line Brawler
- **Canonical source:** `luffy-app/` (Vite + TypeScript + Three.js single-page game)
- **Hosting:** Freebuff Sites static deployment; `freebuff-sites-build/` holds the generated worker and assets
- **Production:** https://luffy-3d.freebuff.site
- **Preview:** https://luffy-3d-uly7fd-preview.freebuff.site

## Repository Layout
- `luffy-app/src/` — game source (Game, entities, systems, UI, voyage, test hooks)
- `luffy-app/scripts/` — `smoke.mjs`, `play.mjs` (21 scenarios), `perf-bench.mjs`
- `.github/workflows/ci.yml` — CI at repo root: Node 22, working-directory `luffy-app`, typecheck + build + smoke
- `luffy-app/README.md` — commands, quality setting, publishing steps
- `luffy-app/CHANGELOG-NEXT.md` — v2/v3 history + v4 audit fixes
- `dist/`, `freebuff-sites-build/` — generated output only; rebuild from `luffy-app/`

## Current Features
- Six 100×100 islands, 8 camps each, dormant boss gates, water hazard, voyage sequence
- Gears 1–5, Haki (Armament/Conqueror), Seastone, Gear 4 stances, Gear 5 awakening
- Progression: XP, combo ranks, level unlocks (2/4/6/8), bounty, save migration
- Quality setting: Auto/High/Medium/Low; Auto lowers one level under 28 FPS; saved in `luffy_3d_quality`
- New UI/systems added outside the quality work: Captain's Log, orders/briefing, audio settings,
  save export/import/reset, rematch/bounty rush, island lore, move catalog, marine reinforcements,
  boss rankings, boss factory and combat handlers modules

## Audit Fixes (2026-12-22)
- Auto quality toast no longer overwrites gameplay toasts; reinforcement chain stops at reinforcements
- Settings panel labels update live; Reduce Motion toggles correctly; M key mute saves settings
- Keyboard input ignores text fields; P does not unpause while a panel is open
- Boss rank bonus persists after reload; imported level capped at 10
- Rematch/rush flags reset on title return and save reset; reduce-motion/quality reset in memory
- Boss slam/burst callbacks fire once per attack
- Player damage popup uses actual HP lost for melee and projectiles
- Reinforcement IDs are unique per caller
- BossFactory uses a typed host interface; Marine Vice Admiral fallback HP fixed to 620
- CI workflow moved to repo root, Node 22, correct working directory
- README/CHANGELOG updated

## Commands
```bash
cd luffy-app
npm run typecheck
npm run build
npm run test:smoke
npm run test:play          # 21 scenarios, about 8-10 minutes
npm run test:play -- --only=21
npm run test:perf
```

## Test Status
- `npm run typecheck` — PASS
- `npm run build` — PASS; production build has no `__luffyTest` hooks
- `npm run test:smoke` — PASS (0 console errors); also checks live Ship Settings labels and Reduce Motion toggle
- Full 21-scenario play test — PASS: 21/21, 0 failed, 0 console errors, 51 screenshots (run before the HUD CSS sync fix)
- HUD CSS sync fix (gameplay HUD classes now match `HUD.ts`): typecheck PASS, build PASS, smoke PASS, Scenario 19 viewport sweep PASS at 1280x720, 390x844, 844x390 with no overlaps/out-of-view HUD or touch elements
- Scenario 21 Auto downgrade: High → Low under 8x CPU throttling, shadows off, resolution 0.75x
