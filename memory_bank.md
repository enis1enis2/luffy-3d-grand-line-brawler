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

## Deep Audit Fixes (2026-12-22)
- **Batch 1 (Collision, Water, Player): COMPLETE + VERIFIED**
  - `Collision.ts`: `resolveEntityObstacles` now runs 2 passes, checks `velocityY <= 0.1` before walkable step-up (no jump velocity zeroing), and checks `pos.y + entityHeight > ob.y + 0.05` for elevated obstacles.
  - `Player.ts` & `Game.ts`: `player.update(..., sinking)` skips ground clamping/dashes/attacks while `waterActive` is true so water sinking works smoothly; Gear 4 applies `tarnishedTimer` on stamina expiry as well as timer expiry; `attackGear` snapshot keeps Giant Smash consistent and preserves the 4s shrunken-legs penalty if Gear 3 expires mid-swing; `Player.reset()` resets `dashTimer`, `dashCooldown`, `facingYaw`, `bounceCount`, `gear5BounceCount`, `visual.position.y`, and `attackGear`. Removed dead `jumpHoldTimer`.
  - Verified: `npm run typecheck` PASS, `npm run build` PASS, `npm run test:smoke` PASS (0 console errors), `npm run test:play -- --only=3/7/14` PASS (group alert/leash return, gears, water rescue).
- **Batch 2 (Game state hygiene + wiring): COMPLETE + VERIFIED**
  - `Game.ts`: `debugMode` field reused in 3 places; `drainInputQueues()` called in TITLE/PAUSED/DEFEAT/VICTORY branches and hit-stop; `combat.reset()` + `drainInputQueues()` in `loadIsland` and `startVoyage`; `returnToTitle()` full cleanup (finalReturnTimer, clearEnemies/Transients, combat/haki/player reset, releaseGate, toast reset, touchQueue); `triggerRocket()` max 18-unit range + forward cone (dot >= 0.2); `waterActive` + `activeObstacles` passed to `cameraRig.update`/`player.update`; `cameraRig.update` called during hit-stop.
  - `CameraRig.ts`: obstacle/wall occlusion avoidance (ray-box slab casting); removed unused `rightVec`; `obstacles` param on `update()`.
  - `Enemy.ts`: dormant boss hit immunity (`receiveHit` early-return when dormant); IDLE-only sneak bonus (+50%); RETURN->ALERTED on hit; RETURN steering targets home position; `respawn()` restores `dormant = this.isBoss` and `Object.assign(sm.config, initialSmConfig)`.
  - All 5 bosses (`CaptainBrute`, `FishmanCaptain`, `MarineOfficer`, `StormCaptain`, `TidalEmperor`): `onRespawn()` resets phase/vulnerable/timers/bobTime/slamRadius/ring visibility/attackElement/pivot rotations/bodyMat emissive.
  - `CombatSystem.ts`: `reset()` method clears `hitStopTimer`.
  - `VoyageScene.ts`: `dispose()` now disposes `sunMesh` (leak fix).
  - `HUD.ts`: route nodes cached (`routeClearedEls`, `routeTargetEl`, `routeShipEl`); no per-frame DOM rebuild; minimap crosshair fixed (`size - pad, size / 2`).
  - `MoveCatalog.ts`: finisher input labels fixed to `V (G2/G3/G4/G5)`.
  - `SaveStore.ts`: `importSave()` version check (>SAVE_VERSION rejected), `migrateProgress()` reconciliation of level/xpIntoLevel from xpTotal, `emptyAdventureLog()` default, removed unused `MAX_LEVEL` import.
- **Batch 3 (audio/disposal/misc): COMPLETE + VERIFIED**
  - Island spawn/obstacle overlaps: `island3.json` camp c1 marine_grunt moved from offset `(0, -2)` (inside pillar p1 at -22,18) to `(2.5, -2)` — clear of pillar, still on platform. All other islands verified clear.
  - `AudioSystem.ts`: `musicTimer` properly cleared in `dispose()` and `setMusicFast()`; `setTimeout` calls are short-lived one-shot sound schedulers — no leak, no change needed.
  - `VoyageScene.ts`: removed per-frame `new THREE.Vector3()` allocation in `updateVisuals()` (deckOff axis) — cached as `deckOff`/`upAxis` fields.
  - `OceanSurface.ts`: `foamMat.clone()` materials disposed via `disposeObject3D`; no per-frame Vector3 allocations — no change needed.
  - `ArenaBuilder.ts`: lighting reset on remount, `dispose()` complete, gate rotation is cosmetic-only (collision axis-aligned) — no change needed.
  - `testHooks.ts` `setLevel()`: O(max 10) loop, trivial — no change needed.
  - `perf-bench.mjs`: `--use-angle=d3d11` made Windows-only (`os.platform() === 'win32'`), safe on Linux/macOS.
  - `freebuff-sites-build/`: sync is a documented manual 3-step publish process (`luffy-app/README.md:60-68`), no code change needed.
  - Verified: `npm run typecheck` PASS, `npm run build` PASS, `npm run test:smoke` PASS (0 console errors), `npm run test:play -- --only=14` PASS.
