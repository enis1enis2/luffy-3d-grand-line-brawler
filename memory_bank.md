# Memory Bank — Luffy 3D Game Web

## Project Overview
- **Name:** Luffy 3D — Grand Line Brawler
- **Canonical source:** repository root (Vite + TypeScript + Three.js single-page game)
- **Hosting:** Freebuff Sites static deployment; `freebuff-sites-build/` holds the generated worker and assets
- **Production:** https://luffy-3d.freebuff.site
- **Preview:** https://luffy-3d-uly7fd-preview.freebuff.site

## Repository Layout
- `src/` — game source (Game, entities, systems, UI, voyage, test hooks)
- `scripts/` — `smoke.mjs`, `play.mjs` (21 scenarios), `perf-bench.mjs`
- `.github/workflows/ci.yml` — CI at repo root: Node 22, working-directory root, typecheck + build + smoke
- `README.md` — commands, quality setting, publishing steps
- `CHANGELOG-NEXT.md` — v2/v3 history + v4 audit fixes
- `dist/`, `freebuff-sites-build/` — generated output only; rebuild from root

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
  - `freebuff-sites-build/`: sync is a documented manual 3-step publish process (`README.md:60-68`), no code change needed.
  - Verified: `npm run typecheck` PASS, `npm run build` PASS, `npm run test:smoke` PASS (0 console errors), `npm run test:play -- --only=14` PASS.

## Phase 0 — Deep Audit Status Inventory (2026-12-22, read-only verification of all IDs)

Every ID H1–H7, M1–M11, L1–L7, and DEAD-CODE/DEDUP was inspected directly in code on disk:

| ID | Status | Evidence |
|----|--------|----------|
| H1 Water Hazard | APPLIED | Game.ts gates input on `!waterActive`; Player.ts sinking skips clamping/attacks |
| H2 Gear 4 Lockout | APPLIED | Player.ts `tarnishedTimer` on timer + stamina expiry |
| H3 Gear 3 Mid-Swing | APPLIED | Player.ts `attackGear` snapshot; `finishAttack` `gear3WeakTimer` |
| H4 Platform Step-Up | APPLIED | Collision.ts `velocityY <= 0.1` before step-up |
| H5 Elevated Obstacles | APPLIED | Collision.ts `pos.y + entityHeight > ob.y + 0.05` |
| H6 Dormant Boss Bypass | APPLIED | Enemy.ts `receiveHit` early-return when dormant |
| H7 Leak & Stale Build | PARTIAL | `sunMesh` dispose APPLIED; `freebuff-sites-build` sync = manual deploy |
| M1 Camera Occlusion | APPLIED | CameraRig.ts ray-box slab casting |
| M2 Input & Hit-Stop Leakage | APPLIED | `drainInputQueues()` in all non-PLAYING states + hit-stop |
| M3 Player.reset() | APPLIED | dashTimer/dashCooldown/facingYaw/bounceCount/gear5BounceCount/visual.position.y |
| M4 returnToTitle() | APPLIED | clearEnemies/Transients, combat.reset, player.reset, finalReturnTimer, touchQueue |
| M5 Untargeted Grapple | APPLIED | `maxRocketRangeSq=18*18`, forward cone `dot>=0.2` |
| M6 Single-Pass Collision | APPLIED | Collision.ts 2-pass loop |
| M7 Repeated Sneak Attacks | APPLIED | `wasIdle` only true for IDLE state, not RETURN |
| M8 Bad Retreat Steering | APPLIED | RETURN targets `homePosition` |
| M9 Boss onRespawn | APPLIED | All 5 bosses restore state |
| M10 Overlapping Spawns | APPLIED | island3.json grunt moved off pillar; island4 pillar-on-platform = intentional |
| M11 Save Import & HUD Thrashing | APPLIED | SaveStore version/migrateProgress/emptyAdventureLog; HUD cached route nodes |
| L1 Minimap Crosshair | APPLIED | HUD.ts `lineTo(size-pad, size/2)` |
| L2 TouchControls | PARTIAL | `setVisible()` did not reset `moveX`/`moveY` — FIXED |
| L3 MoveCatalog | APPLIED | Finisher labels `V (G2/G3/G4/G5)` |
| L4 Audio Cleanup | APPLIED | `musicTimer` cleared; `setTimeout`s are one-shot |
| L5 Voyage/Ocean Allocations | APPLIED | `deckOff`/`upAxis` cached; foam materials disposed |
| L6 ArenaBuilder | PARTIAL | Lights on `scene` not `group` (cosmetic); `createPlankTexture` void-suppressed |
| L7 Test Hooks & Bench | APPLIED | perf-bench Windows-only flag; `setLevel` normalized by `tryLevelUpFromXp` |
| DEAD-CODE/DEDUP | PARTIAL | `computeObjective` double-call per frame — FIXED; `this.container` void-suppressed |

## Phase 1 — Fixes Applied (2026-12-22)

- **L2 TouchControls stick reset** (`src/ui/TouchControls.ts:133-137`): `setVisible(false)` now resets `moveX`/`moveY` to 0 and recenters the stick knob so a hidden stick can't leak drift input.
- **DEAD-CODE computeObjective dedup** (`src/Game.ts`): `computeObjective()` was called twice per frame (once inside `buildMinimap()`, once in `render()` with identical args). Now computed once in `render()` and passed to `buildMinimap(objective)`; reused for minimap data and edge-arrow angle.
- **Verification after Phase 1**: `npm run typecheck` PASS; `npm run build` PASS; `npm run test:smoke` PASS (0 console errors); `npm run test:play -- --only=3/7/14` PASS (group alert/leash return, gears, water rescue).

**Deferred (low risk / cosmetic / manual):** H7 freebuff-sites-build sync (manual 3-step publish per `README.md`), L6 ArenaBuilder lights-to-group (cosmetic, collision is axis-aligned).

## FATİH Project / Vestel SmartBoard Support (2026-12-22)

First-class support for Turkish public school interactive whiteboards (65"–86" IR multi-touch, 1080p/4K UHD, Pardus ETAP Linux / Windows, Core i3 + 4 GB RAM baseline).

### Changes

- **`src/styles.css`** — Classroom breakpoints at `min-width: 1080px` (1080p) and `min-width: 2160px` (4K UHD):
  - `touch-action: none` + `user-select: none` on `#app`, `canvas`, `.touch-controls`, `.t-btn`, `.t-gear`, `.mini-btn`, menu/end buttons.
  - Enlarged hit targets: stick 170px (1080p) / 210px (4K), knob 72px / 92px, action buttons 72–116px, gear buttons 64–80px — all ≥44px minimum tap target.
  - Scalable typography via `clamp()` for HUD labels, buttons, toasts, posters, water prompt.
  - Keyboard-only hint bar (`.hud-bottom`) hidden on `pointer: coarse` devices; touch overlay provides the same actions.
  - Reduced-motion disables `backdrop-filter` blurs and CSS animations on low-end integrated graphics.
  - `:active` feedback scaling for passive stylus taps (no hover state).
- **`src/core/InputManager.ts`** — Unified Pointer Events (`pointerdown`/`pointermove`/`pointerup`/`pointercancel`/`pointerleave`) with `pointerId` multi-pointer tracking in a `Map`. Supports 10+ simultaneous touches without stuck states. `getPointer(pointerId)` / `getActivePointers()` expose pointer state. Existing mouse/keyboard listeners retained.
- **`src/ui/TouchControls.ts`** — Migrated from `TouchEvent` to Pointer Events. `activePointers` map (`pointerId` → `'stick' | 'action'`) allows simultaneous stick + action touches. Action buttons bind both `pointerdown` and `mousedown` (with 50ms debounce) for test/browser compatibility.
- **`src/Game.ts`**:
  - `touch-action: none`, `user-select: none`, `-webkit-user-select: none` on the WebGL canvas.
  - `visibilitychange` listener pauses/resumes `GameLoop` when the tab/window is hidden (saves CPU on long classroom sessions).
  - `applyRendererResolution()` caps DPR at 1.5 on 4K UHD screens (`screen.width >= 2160 || screen.height >= 1440`) to protect integrated Core i3 fill-rate.
- **`src/voyage/OceanSurface.ts`** — Vertex grid reduced from 56×56 to 28×28 on low quality; `computeVertexNormals()` skipped on low quality.
- **`index.html`** — Viewport meta: `user-scalable=no`, `maximum-scale=1.0`, `viewport-fit=cover`; `theme-color`; `mobile-web-app-capable` / `apple-mobile-web-app-capable`; `lang="tr"`. `index.html` lang changed `en` → `tr`.
- **`freebuff-sites-build/assets/`** — Rebuilt and synced from `dist/` (new JS/CSS asset hashes).

### Verification
- `npm run typecheck` — PASS
- `npm run build` — PASS
- `npm run test:smoke` — PASS (0 console errors; touch Armament toggle OK)

### Open issues / remaining
- Full 21-scenario play test not yet re-run after FATİH changes (prior run was PASS before this branch).
- Pardus ETAP (Linux) / Windows fullscreen & kiosk behavior verified only via viewport meta + `user-scalable=no`; no physical IWB available for testing.
- `freebuff-sites-build/assets/` is synced from `dist/` after every build (stale hashed files are removed).

## Audit v5 (2026-12-23)

Other agents flattened the repo to the root, changed HUD CSS positions, added `InstancedMesh` particles, ocean normal throttling, and level JSON formatting. Audit findings and fixes:

| Area | Finding | Fix |
|---|---|---|
| Hygiene | `freebuff-sites-build/manifest.json` and `worker.js` were all NUL bytes | Restored from root `worker.js` + manifest JSON |
| Hygiene | `freebuff-sites-build/assets/` was stale (old JS `index-lQnm3bXe.js`), `dist/` older than source | Rebuilt and synced `dist/` and `freebuff-sites-build/assets/` |
| Hygiene | Empty leftover `luffy-app/` folder | Removed |
| Hygiene | `index.html` had `lang="tr"` while all UI text is English | Set `lang="en"` |
| Bug | Save import dropped `bossGear5Awakened` | `importSave` passes the flag into `migrateProgress` |
| Bug | Save reset left `bossGear5Awakened` true (Gear 5 at LV 1) | Reset clears the flag |
| Bug | Hard-mode boss tempo was lost on respawn (`initialSmConfig` not scaled) | New `Enemy.applyTempoScale()` scales config and initial config |
| Bug | `InputManager` drag condition `pointerId === activePointers.size - 1` | Track `dragPointerId` |
| Bug | TouchControls used one 50 ms debounce for all buttons, blocking simultaneous multi-touch presses | Per-button debounce |
| Bug | Camps/boss arenas slightly outside `isLandAt` on Islands 1,2,4,6 could trigger water hazard inside camps | New `isSafeGroundAt()` covers land, camp circles, and boss arena |
| Bug | Camps near the coast sat on the beach slope, so characters looked like they floated above the shore | Terrain heightmap now stays level (target y = 0) under camp circles and the boss arena, with a blend to the beach slope outside (flat pad of ~1 grid cell so interpolation covers the safe circle) |
| Bug | Island 6 lore said fishmen fight harder near water, but the rule excluded theme `final` | Rule includes theme `final` |
| Bug | `player.gear5Awakened` was cleared on island load/import | Restored from `bossGear5Awakened` in `loadIsland` and `importSaveText` |
| Lore | IslandLore boss names did not match boss display names | Island 1 `Captain Brute`, Island 4 `Marine Vice Admiral` |
| Lore | MoveCatalog typo "inflame" and duplicate `V (G3)` entry | Fixed to "inflate"; removed duplicate |
| Optimization | `ParticleSystem.commitInstances` allocated `new THREE.Quaternion()` per particle per frame | Cached identity quaternion; removed unneeded `vertexColors` |
| Optimization | `CameraRig` occlusion allocated an array per obstacle per frame | Allocation-free slab test |
| Optimization | HUD rebuilt overhead bars and floating text DOM every frame | Pooled DOM nodes; text writes only when changed |
| Optimization | `Game` fixed step allocated a new touch queue every tick | Swap and reset two queues |
| Optimization | `VoyageDirector` queried 8 DOM nodes per tick | Cached node references |
| Optimization | Projectile allocated a Vector3 per throw | Cached temp vector |
| Optimization | Audio music kept running while tab hidden | `AudioSystem.setPageHidden()` stops music and suspends context |
| General | Dead HUD code: hidden `Next Island` button, hidden end bounty, unused `lastComboRank`; dead `container`/`islandStartXpTotal`/`projOut` fields | Removed dead code; end poster now shows bounty |

Verification: `npm run typecheck` PASS; `npm run build` PASS (`index-CXO_uDLw.js`, `index-BAWd0jQ6.css`, `three-CaWbGu_A.js`); `npm run test:smoke` PASS (0 console errors); play scenarios 16 (save) and 19 (viewports) PASS. Full 21-scenario play test was not re-run after v5. Production was redeployed after v5 with bundle `index-CXO_uDLw.js`; live HTML and assets match local `dist/` by SHA-256.

## Audit v6 (2026-12-24)

Hardening pass over the uncommitted v6 changes in `src/`; details in `CHANGELOG-NEXT.md` ("Luffy 3D — v6 Audit Hardening").

| Area | Fix |
|---|---|
| Combat | Non-positive/non-finite damage rejected in `Enemy.receiveHit`; `Player.takeDamage` clamps; sneak derived only from `res.sneak` (IDLE), removing false sneak on RETURN; finite hit-stop guard; projectile zero-velocity fallback; gatling tick remainder drained |
| Conqueror stun | STAGGER held for 2.6 s while `stunTimer > 0`; shield-break staggers keep their shorter `staggerDuration` |
| Save / collision | `importSave` requires numeric `version` and accepts legacy `totalKos`-only saves; `clampToArena` floor 0 |
| Disposal / hygiene | `BossFactory` disposes replaced boss root; `OceanSurface.dispose` no double-dispose; `Game.container` kept + documented for `testHooks.getDisposeDiagnostics()`; shared `lerpAngle`; dead `void speedFactor` removed |
| Optimization | Reusable HUD DTO pools, `ParticleSystem` particle pool, in-place `InputManager` pointer/delta objects, ocean normals every 2nd frame on medium/high |

Verification: `npm run build` (typecheck + Vite) PASS (`index-Dhto56nP.js`, `index-BAWd0jQ6.css`, `three-CaWbGu_A.js`); `npm run test:smoke` PASS (0 console errors); full `npm run test:play` **21/21 PASS**, 0 console errors, 51 screenshots. `dist/` and `freebuff-sites-build/assets/` byte-identical (SHA-256). Live site still serves v5 (`index-CXO_uDLw.js`); v6 deploy from `freebuff-sites-build` is manual. Changes uncommitted (no commit/push without user request).
