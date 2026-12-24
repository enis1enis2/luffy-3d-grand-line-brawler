# Luffy 3D — v2 Build & Refactor Changelog

Date: 2026-12-18
Scope: all changes are inside `luffy-app/` only. Nothing outside `luffy-app/` was read, modified, moved, or deleted.

Verification legend used below:
- **TESTED**: ran a command/check and saw it pass.
- **CODE-INSPECTED**: implemented and verified by reading/typing only; not exercised in a running browser.
- **NOT VERIFIED**: not checked or blocked.

---

## 1. Completed Items

### Phase 0 — Tooling & Repo Hygiene
- **TESTED** `src/vite-env.d.ts` added (`/// <reference types="vite/client" />`), fixing the missing CSS type import.
- **TESTED** `node_modules` was reinstalled with `npm ci` (23 packages) before gameplay edits; `dist/` was rebuilt.
- **TESTED** `luffy-app/.gitignore` added with `node_modules/`, `dist/`, `.vite/`, `*.local` (previously only `.freebuff/.gitignore` existed).
- **TESTED** `npm run typecheck` (`tsc --noEmit`) exists and passes.
- **TESTED** `three` is split into its own Vite vendor chunk via `build.rollupOptions.output.manualChunks`; last build output:
  - `dist/index.html` 0.49 kB
  - `dist/assets/index-*.css` 23.62 kB
  - `dist/assets/index-*.js` 222.86 kB
  - `dist/assets/three-*.js` 496.80 kB
- **TESTED** `npm run build` succeeds cleanly.
- **TESTED** line endings in `src/`, `scripts/`, config files, `.gitignore` are LF-only.
- **TESTED** folder check confirms `src/systems/` is the only system folder; no `src/system/` exists.
- **TESTED** `?debug=1` creates `DebugOverlay` showing FPS, island, level, XP, gear, lockout state, active enemies, and each enemy's kind/state/distance from home/HP (DOM confirmed in smoke test).
- `site.json`, `deploy-manifest.json`, `worker.js`, and `.freebuff/` were not modified.

### Phase 1 — Code-Health Hardening
- **CODE-INSPECTED** `src/systems/Dispose.ts` adds recursive `disposeObject3D` / `removeAndDispose` for geometries, materials, textures, and skeleton data.
- **CODE-INSPECTED** `ArenaBuilder` keeps all island visuals in one group and disposes them on unload; enemy/projectile/pickup meshes are disposed on death/removal; voyage scene disposes all of its objects on finish.
- **CODE-INSPECTED** `R` restart is restricted to `DEFEAT` / `VICTORY` screens only.
- **CODE-INSPECTED** `markIslandCleared` and all `localStorage` access use `try/catch`.
- **TESTED by code search / CODE-INSPECTED** jump is bound to `Space` only; no Up-arrow jump alias exists.
- **CODE-INSPECTED** camera shake uses deterministic damped sine functions (no per-frame `Math.random()`), with FOV kick and distance push; `reduceMotion` is stored in `luffy_3d_reduce_motion`, toggled from title/pause, and disables shake/FOV/flashes and converts voyage to fades.
- **CODE-INSPECTED** Hard mode: HP ×1.35, windup/recovery multipliers floored at ×0.8 (max 1.25× faster), and +1 extra enemy per camp. No enemy speed multiplier above 1.25× is used.

### Phase 2 — 100 × 100 Islands
- **TESTED** all 6 level JSON files parse and contain `size: 100`, `arenaRadius: 50`, `dock`, 8 camps each, `bossArena` with `triggerRadius` and `gate`, and the expected bosses:
  - Island 1: `captain_brute` (Captain Brute)
  - Island 2: `marine_captain` (Marine Captain)
  - Island 3: `fishman_captain` (Fishman Captain), `hazard: "water"`
  - Island 4: `marine_vice_admiral` (Marine Vice Admiral)
  - Island 5: `storm_captain` (Storm Captain)
  - Island 6: `tidal_emperor` (Tidal Emperor)
- **CODE-INSPECTED** `Collision.clampToArena` uses the square `[-arenaRadius, +arenaRadius]` footprint.
- **CODE-INSPECTED** `CameraRig` far plane raised (320), camera bounds use `arenaRadius + 12`.
- **CODE-INSPECTED** `ArenaBuilder` was rewritten: irregular procedural coastline heightmap, beach/seabed ring, ocean radius 420, fog 72–245, dock pier, camp markers/props, boss arena ring and locking gate obstacle, instanced trees/rocks/crates/barrels, clouds at distance 95+, shadow camera following the player with texel snapping.
- **CODE-INSPECTED** enemies farther than 45 units from the player run AI at 10 Hz with visual updates skipped.
- **CODE-INSPECTED** HUD has the top-right minimap canvas showing player, dock, camps (idle/alerted/cleared), and boss, plus objective text and minimap objective marker; `"OPEN WORLD"` no longer exists in source.
- **CODE-INSPECTED** water hazard: 3 s sinking timer; `X` or HUD button rescues to last safe ground for 10 HP, timeout costs 25 HP and returns to safe ground, HP never drops below 1. Applies to sea on normal islands and low ground on Island 3.
- **CODE-INSPECTED (design fix)** Island 3 cove platforms were extended with connecting walkways so the dock, all 8 camps, and the boss platform are reachable on foot.
- **CODE-INSPECTED** Island 3 enemies stay on the walkable platforms: on water-hazard islands enemy movement is constrained to platform obstacle footprints, they steer along edges toward the player, and a safety fallback returns any enemy that enters the water to its home platform (`Collision.isOnPlatform`, `Enemy.steerOnPlatforms`).
- **CODE-INSPECTED** minimap + objective arrow were not visually inspected.

### Phase 3 — Camp Aggro System
- **CODE-INSPECTED** finite camps replace `updateOpenWorldSpawns`; all camps are placed away from the dock (dock corridor spawn is calm; smoke test showed 0/8 camps cleared and 0.0 home distance on IDLE spawns).
- **CODE-INSPECTED** state machine: `IDLE → ALERTED (0.6 s "!" bounce) → CHASE → WINDUP → ATTACK → RECOVER → CHASE`, plus `RETURN`, `STAGGER`, `DEFEATED`; enemies never start an attack while `IDLE`.
- **CODE-INSPECTED** notice radii: Grunt 12, Shield Guard 10, Clown Pirate 12, Cannon Crew 22, Blade Assassin 18, Seastone Hunter 14, Fishman Brawler 14.
- **CODE-INSPECTED** detection is ~140° front vision cone OR within half notice radius (hearing); taking damage forces `ALERTED` from any distance (dormant bosses are skipped by combat checks).
- **CODE-INSPECTED** group alert: an `ALERTED` enemy alerts campmates within 8 units after 0.4 s.
- **CODE-INSPECTED** leash: player >35 units away for 6 s or enemy >45 units from home sends it to `RETURN`, where it walks home and heals; bosses never leash.
- **CODE-INSPECTED** bosses remain dormant until all camps are cleared AND the player enters `bossArena.triggerRadius`; then the gate locks and the boss wakes with intro roar. Entering the arena early shows a `CLEAR ALL CAMPS FIRST! x / 8` hint once per entry and does not wake the boss.
- **CODE-INSPECTED** sneak attack: hitting an `IDLE`/`RETURN` enemy deals +50% and shows a `"Surprise!"` popup.
- **NOT VERIFIED** actual aggro, group alert, leash return, sneak damage, and gate lock behavior in live gameplay (needs manual play-test).

### Phase 4 — Gears, Combat, Lore
- **CODE-INSPECTED** Gear 1 baseline restored; Gear 2 speed ×1.5, attack cooldown ×0.714 (×1.4 rate), dash ×1.3, 6 stamina/s drain, ×0.9 damage, 0.07 s Jet Gatling tick, pink/steam visuals.
- **CODE-INSPECTED** Gear 3 Giant Smash: 0.7 s windup, 3× damage, wide radius, heavy hit-stop, breaks shields; only Giant Smash triggers the 4 s shrunken-legs penalty (speed ×0.6, no jump, no gear swap, no stamina regen).
- **CODE-INSPECTED** Gear 4 has 3 stances in order Bounce → Snake → Tank, cycled by `G` or re-pressing `4`; 11 s max timer, 6.5 stamina/s drain, 12 s Tarnished lockout (no gears above 1, stamina regen 5/s). Snake gets longer reach and projectile weave; Tank takes 50% damage / slow / counter-punch; Bounce gets high mobility and knockback.
- **CODE-INSPECTED** Gear 5: 25 s, 4/s drain, 5 s exhaustion (speed ×0.65, no gears above 1), speed ×1.6, longer reach, white hair/cloud trail, only Gear 5 breaks the Tidal Emperor Phase 3 aura.
- **CODE-INSPECTED** Seastone locks Gears 2–5 for 4 s with no stamina drain and never blocks Haki/Armament.
- **TESTED (smoke)** mobile touch layout: at 390×844, 320×568 and 640×360 the stick, gear row and action grid stay inside the viewport with no overlap; the `ARM` button fits in the existing 3-row grid (PISTOL now shares row 3 with GATL).
- **CODE-INSPECTED** Gear-switch 0.25 s transformation beat and HUD status badge show active gear, timer, Gear 4 stance, and lockout/locked states.
- **CODE-INSPECTED** lightning-typed hits deal 0 damage and pop `"Rubber immune!"`; Storm Captain cycles `blunt`/`wind`/`water`/`lightning` attacks.
- **CODE-INSPECTED** boss/lore renames: Storm Captain, Marine Captain, Marine Vice Admiral, Fishman Captain, Tidal Emperor (old `EmperorDragon`/`StormWarlord`/`MarineAdmiral` files and strings removed; grep returned no matches).
- **CODE-INSPECTED** Fishman Brawler added and spawned on Island 3+; Captain Brute is used only on Island 1.
- **CODE-INSPECTED** Tidal Emperor keeps 3 phases and Gear 5 Phase 3 shield; scripted Gear 5 awakening moved to Phase 2 (when not already unlocked at LV 8).
- **CODE-INSPECTED** Haki split: `E` = Conqueror's Burst (0 damage, never affects bosses; willpower >30 unaffected, 15–30 stunned 2.6 s, <15 knocked out), `H` = Armament Hardening toggle (+25% damage, bypasses Seastone Hunter armor reduction, never blocked by Seastone). `F` Rocket remains fixed-point pull, not homing. A touch `ARM` button toggles Armament and shows an active state that mirrors the HUD tag.
- **CODE-INSPECTED** rubber resistances: blunt/bullet ×0.75; blade/seastone/water/wind ×1.0.
- **CODE-INSPECTED** Pickup has small (15 HP) and big (35 HP) meat with eating animation timer.
- **NOT VERIFIED** gear feel, timers, hit-stop, shield breaks, boss phases, and lightning immunity in live combat (needs manual play-test).

### Phase 5 — Progression, XP, Save Migration, Bounty
- **CODE-INSPECTED** `src/systems/Progression.ts` implements per-enemy XP, boss table 150/200/250/300/350/500, combo ranks C/B/A/S (×1.0/×1.1/×1.25/×1.5), additive bonuses (+25% Perfect Dodge, +50% Balloon reflect, +25% sneak), anti-farm scaling `max(0.4, 1 - 0.1 * (level - tier))`, cap 10.
- **CODE-INSPECTED** level curve `40L + 10L²`; unlocks Gear 2/3/4/5 at LV 2/4/6/8, with final-boss Phase 2 Gear 5 awakening.
- **CODE-INSPECTED** toast strings updated (`GEAR 3 (LV 4) BREAKS THEM`, `GEAR 5 (Press 5) BREAKS THE AURA`, `GEAR X LOCKED — REACH LV X`, etc.).
- **CODE-INSPECTED** old `{ totalKos }` saves migrate at 10 XP per old K.O. inside `try/catch`; new saves store `{ totalKos, xpTotal, xpIntoLevel, level, bounty }`.
- **CODE-INSPECTED** floating `+XP` popup colored per enemy, HUD XP bar and level tag, level-up toast, and running Bounty starting at `30,000,000` (+10,000 per total XP), shown on the Wanted Poster victory card.
- **NOT VERIFIED** actual level-up loop, save migration from a real old save, and Wanted Poster visual layout in browser (needs manual test).

### Phase 6 — Voyage Sequence
- **TESTED (smoke)** cold-open voyage starts from Island 1 title button, passes through `teleport → sailing → arrival`, hides HUD panels during `VOYAGE`, and lands in `PLAYING` on Island 1 with the voyage overlay inactive.
- **CODE-INSPECTED** modules added: `src/voyage/ShipModel.ts`, `OceanSurface.ts`, `VoyageScene.ts`, `VoyageDirector.ts` with VictoryCard → TeleportFx → SailingScene → Arrival (ease-out to `dock.shipStop`, splash, gangplank, Luffy jumps to dock) → NextIsland; final island uses departure ending `"KING OF THE SEAS!"`.
- **CODE-INSPECTED** procedural audio ambience added via `AudioSystem.setVoyageAmbience` (looping brown-noise wind/waves; respects mute).
- **CODE-INSPECTED** skip is Hold `SPACE`/`ENTER` for 1 s after the first 3 s; Reduce Motion turns the voyage into a short fade and hides teleport swirl/fist/hat, with CSS animations/transitions disabled.
- **CODE-INSPECTED** cold open only plays for Island 1 from TITLE; Islands 2–6 buttons load directly on the title screen.
- **NOT VERIFIED** full next-island victory card → sailing → arrival → Island 2 transition, final departure ending, Wanted Poster, skip bar, and voyage visuals (needs manual play-test / screenshots).

### Phase 7 — Animation Polish
- **CODE-INSPECTED** player animations: idle breathing + hat sway, run lean/arm/leg swing, jump takeoff stretch, landing squash + dust, dash afterimages, attack pull-back/overshoot/retract wobble (Pistol/Gatling/Giant Smash), hurt flinch + vignette, eating animation, defeat fall.
- **CODE-INSPECTED** enemy/boss visuals: idle sway, `"!"` alert pop bounce, windup ring telegraphs, hit shake scaled by hit strength, defeat launch/spin/shrink with sparkle/puff, boss roar/phase pulse.
- **CODE-INSPECTED** UI polish: gear-tag pulse, combo rank-up pop animation, eased bar fills, menu card transitions, floating number rendering, parallax/minimap drawing.
- **NOT VERIFIED** all animations and CSS layout visually (no browser screenshots taken; needs manual visual review).

### Automated Smoke Test
- **TESTED** `scripts/smoke.mjs` added and `npm run test:smoke` runs it. It serves `dist/` locally, launches headless Edge/Chrome over DevTools Protocol using Node's built-in `WebSocket`/`fetch` (no new npm dependencies), and checks:
  - title render, canvas, 6 island buttons, HUD bars, minimap, objective, armament tag, water prompt, debug overlay
  - cold-open voyage start and arrival into Island 1 `PLAYING`
  - direct loads of Islands 2–6 with correct island tag, `CAMPS 0 / 8`, expected boss name in objective, no water hazard on spawn
  - mobile touch layout fit at 390×844, 320×568 and 640×360 (stick, gears, action grid in viewport, no overlap) and touch `ARM` button toggles Armament ON/OFF in sync with HUD tag and active state
  - zero console errors / exceptions / error logs
- **TESTED** final smoke run result: `PASS — boot, title, HUD, cold-open voyage, Islands 1-6 load, zero console errors`.
- Notes: smoke needs a built `dist/` (`npm run build` first). Under software rendering the cold open can take longer than real time; the test allows up to 60 s. Set `BROWSER_PATH` if Edge/Chrome is in a non-standard location.

---

## 2. Skipped or Blocked Items

- **No full live playthrough was run.** Camp fights, boss fights to defeat, normal next-island voyage transition, final ending, water rescue prompt/HP loss, save migration with a real legacy save, hard mode, and mobile touch controls are implemented/code-inspected but not verified in a running browser.
- **No visual review.** The smoke test checks DOM/canvas presence and state transitions, not visual appearance; the new HUD/voyage/CSS was not inspected with screenshots.
- **Gear 4 Bounce wall/enemy rebound physics** was not added as a separate bounce-off-obstacles mechanic; Bounce has higher mobility, jump height, knockback, and reduced knockback taken rather than an explicit ricochet. This is a known gap versus a strict reading of the request.
- **Playwright/Chromium package** is not installed; the smoke test uses the existing Microsoft Edge executable instead of adding Playwright as a dependency.

---

## 3. Decisions (`// DECISION:` and design choices)

All in-code decisions are tagged with `// DECISION:` comments. Summary:

1. **Strict directory lock:** only `luffy-app/` was touched; outside artifacts are documented below, not modified.
2. **Square arena clamp:** `Collision.clampToArena` clamps to `[-arenaRadius, +arenaRadius]` so the full 100×100 footprint is usable.
3. **Three.js vendor chunk:** `manualChunks` puts `node_modules/three` in a `three` chunk for separate caching.
4. **New `.gitignore`:** `luffy-app/` had no own ignore file; added one.
5. **Hard mode:** HP ×1.35, windup/recovery ×0.8 (max 1.25× faster), +1 campmate per camp; no unbounded speed increase.
6. **Procedural coastline:** land radius ≈42 ±3.5 with a safe dock corridor (`|x| ≤ 4, z ≥ 38`), keeping camps/boss on land inside radius 50.
7. **Shadow following:** shadow frustum follows the player with texel snapping to avoid shimmer on the larger island.
8. **Finite camps:** remove respawning; camp size fixed per JSON, +1 under Hard.
9. **Boss dormant + gate lock:** bosses stay dormant and non-targetable until all camps are cleared and the player enters `bossArena.triggerRadius`; entering then locks the gate and wakes the boss. The objective marker and text also point to the boss only after all camps are cleared, so objective and gameplay match.
10. **Leash:** player >35 units for 6 s or enemy >45 units from home triggers `RETURN`; heals while returning/idle; bosses never leash.
11. **Sneak attack:** +50% damage while `IDLE`/`RETURN`, `"Surprise!"` popup; damage forces `ALERTED` from any distance.
12. **Group alert:** `ALERTED` enemy wakes same-camp enemies within 8 units after 0.4 s.
13. **Lightning immunity:** lightning-typed hits deal 0 damage with `"Rubber immune!"`; Storm Captain cycles blunt/wind/water/lightning so it still threatens.
14. **Haki split:** `E` Conqueror's Burst costs 50 Haki, 0 damage, threshold 30 willpower (stun 2.6 s between 15 and 30, KO below 15, never bosses); `H` Armament toggle gives +25% damage and bypasses Seastone Hunter armor; never blocked by Seastone. `F` Rocket remains a fixed-point pull.
15. **Seastone:** locks Gears 2–5 for 4 s, no stamina drain, does not affect Haki/Armament.
16. **Gear 3 penalty:** only Giant Smash (Gear 3 bazooka) triggers the 4 s shrunken-legs penalty; it reverts to Gear 1 and blocks swap/jump/stamina regen (speed ×0.6).
17. **Gear 4:** keep 11 s max, drain 6.5/s; stance order bounce → snake → tank; `G` and re-pressing `4` cycle stances; 12 s Tarnished on timer expiry; Gear 5 25 s max, drain 4/s, 5 s exhaustion on expiry.
18. **Gear 5 awakening:** final-boss Phase 2 awakens Gear 5 if not already unlocked at LV 8, before the Phase 3 aura shield.
19. **Rubber resistances:** blunt/bullet ×0.75; blade/seastone/water/wind ×1.0.
20. **Water hazard:** rescue costs 10 HP, timeout costs 25 HP, HP floors at 1; island 3 uses walkable platforms over water low ground.
21. **Island 3 connectivity:** added platform walkways so dock, all 8 camps, and boss arena are reachable on foot. Enemies are kept on walkable platforms on water-hazard islands (edge steering + fallback to home platform).
22. **XP/bounty:** additive bonus modifiers then combo then anti-farm; boss XP 150/200/250/300/350/500; level curve `40L + 10L²`; cap 10; legacy saves convert `totalKos × 10` XP; bounty `30,000,000 + xpTotal × 10,000`.
23. **Combo ranks:** C/B/A/S at 0/10/20/30 hits, using the rank at the kill.
24. **Voyage timings:** next = victory 1.5 s + teleport 2 s + sailing 12 s + arrival 4 s; final = victory 1.5 s + teleport 2 s + departure 10 s; cold open = teleport 1.2 s + sailing 5.5 s + arrival 4 s; Reduce Motion uses one short fade.
25. **Cold open scope:** only Island 1 from the TITLE screen plays the ship arrival; Islands 2–6 buttons load directly.
26. **Voyage skip:** hold `SPACE`/`ENTER` for 1 s after 3 s; disabled in Reduce Motion.
27. **Voyage ambience:** procedural looping brown-noise wind/wave buffer, no external audio.
28. **Restart key:** `R` only restarts on `DEFEAT`/`VICTORY`.
29. **Debug mode:** `?debug=1` enables `DebugOverlay`; Reduce Motion persists in `luffy_3d_reduce_motion`.
30. **Smoke test transport:** use system Edge/Chrome + built-in Node WebSocket CDP instead of adding Playwright as a dependency.

---

## 4. Known Bugs / Items Needing Manual Play-Testing

Please play-test these in a real browser (desktop and mobile):

1. **Camp fight loop:** approach a camp, confirm calm idle enemies, `"!"` alert, group alert within 8 units, leash/return + heal, sneak +50% popup, no attacks while `IDLE`.
2. **All gears 1–5:** Gear 2 Jet Gatling speed/reach/drain; Gear 3 non-bazooka attacks keep Gear 3 while Giant Smash triggers 4 s shrunken legs; Gear 4 stance cycling (4/G), Bounce/Snake/Tank differences, 11 s timer + 12 s Tarnished; Gear 5 25 s + 5 s exhaustion; Seastone 4 s lock; Armament toggle bypass vs Seastone Hunter.
3. **Bosses:** entering the arena before all camps are cleared shows the hint and does NOT wake the boss; after the last camp, entering locks the gate and wakes the boss; all 4 boss types (Captain Brute, Marine Captain, Fishman Captain, Marine Vice Admiral, Storm Captain, Tidal Emperor), Storm Captain lightning immunity popup, Tidal Emperor Phase 2 Gear 5 awakening and Phase 3 Gear 5-only shield break, boss defeat → victory card.
4. **Voyage next-island flow:** Island 1 boss defeat → Wanted Poster → teleport → sailing (compass/title card) → arrival → Island 2 load; skip bar; final departure `"KING OF THE SEAS!"`; Reduce Motion fade; verify old island geometry is gone.
5. **Water hazard:** fall off island / walk off cove platform; 3 s timer; `X` rescue vs timeout HP losses and return to last safe ground; never dies from water.
6. **Progression:** XP popups and modifiers, anti-farm at higher levels, level-up unlock toasts at LV 2/4/6/8, bounty growth, old-save migration, Wanted Poster values.
7. **Mobile/TouchControls:** touch buttons reach all actions including the new `ARM` Armament toggle (keyboard `H` still works). Smoke test checks layout fit and the ARM toggle state; please confirm the feel and reach on a real phone.
8. **Visual review:** minimap/objective arrow, HUD layout with the new minimap on small screens, voyage overlay phases, wanted poster styling, teleport swirl/fist/hat CSS art, combo/gear animations.
9. **Bounce rebound:** decide whether Gear 4 Bounce needs an explicit wall/enemy ricochet mechanic.
10. **Island 3 enemy pathing:** confirm enemies chasing across cove gaps stay on the platforms and follow walkways (they do not walk at water level).

---

## 5. Recommended Cleanups Outside `luffy-app/` (not performed)

The following were observed via the project layout but were deliberately left untouched due to the directory lock:

- Delete the root duplicate `node_modules/` if the root Vite prototype is retired.
- Delete stale root `dist/` build output.
- Remove or archive `freebuff-sites-build/` if it is no longer used for deployment.
- Retire the root Vite prototype files (`src/`, `package.json`, `vite.config.ts`, `index.html`) and the single-file `luffy-3d-prototype.html` once `luffy-app/` is the single source of truth.
- Remove old prompt/planning documents at the repo root that are superseded by this changelog.
- Do not edit `site.json`, `deploy-manifest.json`, or `worker.js` unless hosting configuration changes are required.

---

# Luffy 3D — v3 Verification & Polish Changelog

Date: 2026-12-21. Scope: all changes are inside `luffy-app/` only.
Legend: **TESTED** = a script/screenshot produced in this round proves it; **CODE-INSPECTED** = implemented or read only; **NOT VERIFIED** = no evidence this round.

## 0. Commands Run (final clean run)

- **TESTED** `npm run typecheck` (passes)
- **TESTED** `npm run build` (passes; `dist/index.html` 0.53 kB, CSS 24.56 kB, app JS 229.89 kB, three 496.80 kB)
- **TESTED** production build hook check: `grep -rl "__luffyTest\|installTestHooks" dist` returned no files (`PROD_BUILD_CLEAN`)
- **TESTED** `npm run test:smoke` — PASS (boot, title, HUD, cold-open voyage, Islands 1-6, touch layout 390×844 / 320×568 / 640×360, touch Armament toggle, zero console errors)
- **TESTED** `npm run test:play` — **19/19 scenarios passed, 0 failed, 0 console errors, 49 screenshots**; exit 0
- Test harness: `src/test/testHooks.ts` is dynamically imported in `main.ts` only when `import.meta.env.DEV && ?debug=1`; `window.__luffyTest` exposes `getState`, `teleportPlayer`, `setLevel`, `setHp`, `damageEnemy`, `killAllInCamp`, `killBoss`, `setGear`, `triggerSeastone`, `advanceVoyage`, `setSeed` plus test helpers. Production `dist/` is clean (see above).
- `scripts/play.mjs` (`npm run test:play`) starts a Vite dev server on `127.0.0.1:5178`, drives headless Edge over CDP (no new dependencies), writes `test-artifacts/*.png` and `test-artifacts/results.json`. `test-artifacts/` is gitignored; `test-artifacts/README.md` lists every file. The debug overlay is hidden only while a screenshot is captured.

## 1. Scenario Results

All 19 scenarios passed in the final run. Screenshots are in `luffy-app/test-artifacts/`.

| # | Scenario | Result | Evidence screenshot(s) | Key evidence |
|---|---|---|---|---|
| 1 | Calm start at dock | PASS | `01-calm-start.png` | 10 s at dock: 20 enemies, all IDLE, HP 100 |
| 2 | Aggro order and notice radii | PASS | `02-aggro.png` | Island 2 c6 only; IDLE→ALERTED on all 3 (Cannon Crew reacts first); other camps stay IDLE; no attack before ALERTED |
| 3 | Group alert and leash | PASS | `03-leash-return.png` | Alert spread to 3 campmates; RETURN at 6.0 simulated s; all IDLE at 20.4 simulated s; victim healed 105→125 |
| 4 | Sneak attack | PASS | `04-sneak.png` | Marine Grunt 125→95 (30 damage = 20 × 1.5) with `Surprise!` popup |
| 5 | XP table / sneak / anti-farm | PASS | `05-xp.png` | grunt 10, shield 18, clown 14, fishman 24, cannon 20, blade 26, seastone hunter 34 (28 base × 1.2 low-level vs tier 3); sneak grunt 13 (×1.25); LV 8 blade 10 (24 × 0.4) |
| 6 | Level-ups 2/4/6/8 | PASS | `06-levelup-lv4.png`, `06-levelup-lv8.png` | Toasts name Gear 2/3/4/5; HUD progress text matches `Next: Gear X at LV Y` and `All Gears (1-5) unlocked` |
| 7 | Gears 2/3/4/5, Giant Smash, Seastone, stances | PASS | `07-seastone.png`, `07-gear3-smash.png`, `07-gear4.png`, `07-gear4-bounce.png`, `07-gear5.png` | See gear measurements below; bounce counter 0→1; Gear 4 landing bounce count 1; stance cycle bounce→snake→tank→bounce |
| 8 | Boss gate / defeat / water rescue | PASS | `08-boss-locked.png`, `08-boss-gate.png`, `08-defeat.png`, `08-boss-water-rescue.png` | Early entry shows `CLEAR ALL CAMPS FIRST!`, gate open, boss dormant; after 8/8 camps gate locks and boss wakes with `BOSS FIGHT` toast; HP 0 releases gate; Island 3 water rescue cancels fight, resets boss, opens gate |
| 9 | Storm Captain lightning | PASS | `09-lightning-immune.png` | Phase 2 (blunt, water, lightning): `Rubber immune!` popup; non-lightning attacks reduced HP (HP 94 at popup, later damage observed) |
| 10 | Tidal Emperor phases | PASS | `10-emperor-phase2.png`, `10-emperor-phase3.png`, `10-emperor-shield-broken.png` | LV 1 player: Phase 2 sets `bossGear5Awakened` and max gear 5; Phase 3 shield blocks non-Gear-5 hit; Gear 5 hit breaks shield and reduces HP |
| 11 | Voyage next-island + disposal | PASS | `11-voyage-victory.png`, `11-voyage-teleport.png`, `11-voyage-sailing.png`, `11-voyage-arrival.png`, `11-island2-loaded.png` | Phases victory→teleport→sailing→arrival; Island 2 loaded; renderer memory geometries 254→188, textures 1→1, programs 9→9 |
| 12 | Skip and Reduce Motion | PASS | `12-reduce-motion.png` | Skip bar appears after 3 s; holding Space skips to Island 2; Reduce Motion phases only victory→teleport; edge-arrow CSS animation `none` |
| 13 | Final ending | PASS | `13-final-victory.png`, `13-final-departure.png`, `13-final-ending.png`, `13-final-title.png` | Island 6 boss KO → `KING OF THE SEAS!` departure → automatic title return |
| 14 | Water rescue and timeout | PASS | `14-water-prompt.png`, `14-water-timeout.png` | Rescue prompt with countdown; rescue cost 10 HP (50→40); timeout cost 25 HP (40→15); HP floor 1; returned to safe ground |
| 15 | Island 3 enemies and water | PASS | `15-enemy-platforms.png` | 3 lured enemies stayed at min Y 1.2; moved; took damage (killable); never reached water level |
| 16 | Save migration / corrupt / blocked storage | PASS | `16-save-migration.png`, `16-blocked-storage.png` | `{ totalKos: 24 }` → LV 3, 240 XP, no errors; corrupt JSON resets to LV 1; blocked localStorage boots and plays |
| 17 | Disposal across 5 rounds of Islands 1-6 | PASS | `17-disposal.png` | Average geometries round 1 252.2 → round 5 252.2; textures 1→1; max geometries 320; max textures 1 |
| 18 | Performance | PASS | `18-performance.png` | FPS table below (software rendering) |
| 19 | Viewport sweep | PASS | `19-{1280x720,390x844,844x390}-{title,playing,victory,defeat}.png` | No overlaps or out-of-view elements at all 3 sizes; corner clamp values below |

## 2. Bugs Found and Fixed

- **Landscape phone overlap (scenario 19):** at 844×390 the top-right minimap/objective/enemy stack overlapped the bottom-right action grid. Fixed with compact right-cluster sizes and a smaller minimap under `@media (max-height: 480px)`; re-test passes with no overlaps.
- **Console 404 errors:** the browser requested a missing favicon (4 log errors). Added `<link rel="icon" href="data:," />` to `index.html`; final run has 0 console errors.
- **Gear 5 full duration unreachable (scenario 7/balance):** with 5 stamina/s drain a full 100 stamina bar ended Gear 5 at 20.0 s, so the 25 s cap never applied. Changed Gear 5 drain to 4/s (`// DECISION:` in `Player.ts`); measured duration is now 25.05 s from full stamina. (v2 numbers otherwise kept.)
- **Camera clamp shape (gap 12):** `CameraRig` clamped to a circle (`arenaRadius + 12`) while entities used the square footprint. Changed it to a square clamp (`±(arenaRadius + 12)`) and tested the corner (camera 38.7 / 57.24, limit 62.01).
- **Storm landmark gap (gap 5):** the storm theme had only lightning rods. Added two fort wall pieces and two masts with yards in `ArenaBuilder.buildLandmarks`.
- **Test-harness issues fixed during this round (not game bugs):** reload race that briefly hid `window.__luffyTest`; fixed waits under slow software rendering (game time is capped by `MAX_FRAME_DT`, so the harness now measures durations with `Game.simTime`); Storm Captain lightning only exists in phases 2–3; Tidal Emperor test now resets to LV 1 after clearing camps (camp XP had raised the level); Gear 7 timer waits now clear camps first so chasers cannot kill the idle player; leash test uses the safe dock spawn instead of a coast-edge point that pushed the player into water.

## 3. Gaps (Section 3) Status

1. **Boss objective text/gating — CLOSED.** Kept the strict gate: boss wakes only after all 8 camps are cleared AND the player enters `bossArena.triggerRadius`; objective text now matches (v2 change confirmed in scenario 8).
2. **Gear 3 form time — CLOSED (TESTED).** 8 s timer, 4/s drain, expiry reverts to Gear 1 with no penalty. Measured 8.10 s and penalty 0; only Giant Smash gives the 4 s shrink (measured 4.13 s).
3. **Gear 4 Bounce rebound — CLOSED (partly TESTED).** Enemy-hit ricochet tested (bounce counter 0→1). Wall/pillar/arena-edge reflection while dashing or attacking is implemented with the shared 1/s cooldown (`// DECISION:` in `Player.ts`), but the wall path was not separately triggered by a scenario — CODE-INSPECTED only.
4. **Gear 5 cartoon moves — PARTLY CLOSED.** Landing bounce tested (count 1); Gear 5 breaks the Tidal Emperor Phase 3 aura (scenario 10). Curved punches bypassing Shield Guard guard and Bazooka launch-stretch/sling are implemented (`CombatSystem.ts`, `Enemy.launchStretch`), but were not separately scripted/measured this round — CODE-INSPECTED only.
5. **Theme landmarks — CLOSED (CODE-INSPECTED + partially visible).** All six themes now have landmarks in `ArenaBuilder.buildLandmarks`: dock (lighthouse tower + wreck/ruins), marine base (fort walls/arches + watchtower), cove (coral-colored arch ruins), sky (ruined columns + floating golden pyramid), storm (fort walls + masts + lightning rods, added this round), final (ruins + dragon-ship prow, mast and sail). No dedicated landmark tour screenshots were taken.
6. **In-world objective arrow — CLOSED (TESTED for behavior + Reduce Motion).** Edge arrow added (`HUD.ts`, `styles.css`, `Game.edgeArrowAngle`); minimap arrow points to nearest camp/boss. Scenario 12 confirms animation is `none` under Reduce Motion; pointer targeting itself was code-inspected and visible in screenshots, not measured numerically.
7. **Voyage extras — CLOSED (TESTED via screenshots).** Seagulls already existed; added bow spray (`VoyageScene.bowSpray`). `11-voyage-sailing.png` shows seagulls, ship, Log Pose compass needle and `NEXT DESTINATION — Island 2` title card.
8. **Touch parity — CLOSED.** Added `ARM` (Armament, H) and `STNC` (Gear 4 stance, G) touch buttons; layout now has 3 rows / 11 buttons. Smoke tests ARM toggle; screenshots at 390×844 and 844×390 show both buttons without overlap. STNC touch handler is CODE-INSPECTED; keyboard `G` cycle is tested in scenario 7.
9. **Island 3 enemy movement — CLOSED (TESTED).** Platform-constrained steering + home-platform fallback (v2) verified in scenario 15: 3 lured enemies stayed above Y 1.2 and remained damageable.
10. **Defined values — CLOSED.** `Progression.ts` documents enemy tier per kind and confirms combo thresholds C/B/A/S at 0/10/20/30. Values listed in section 4 below.
11. **Willpower thresholds — CLOSED.** Documented in `Enemy.ts` header comment and in the table below.
12. **Clamp consistency — CLOSED (TESTED corner).** Player/Enemy use square `clampToArena`; camera uses matching square bound + 12; minimap maps the 100×100 square. Scenario 19 corner test: player (48.83, 48.83) at limit 48.84; enemies max |x|/|z| 33.5; camera (38.7, 57.24) inside limit 62.01; minimap size 100.

## 4. Defined Values (gaps 10 & 11)

Enemy XP table (base XP, tier; `Progression.ts`): Marine Grunt 10/t1, Clown Pirate 14/t1, Shield Guard 18/t1, Cannon Crew 20/t1, Fishman Brawler 22/t2, Blade Assassin 24/t2, Seastone Hunter 28/t3; bosses Captain Brute 150, Marine Captain 200, Fishman Captain 250, Marine Vice Admiral 300, Storm Captain 350, Tidal Emperor 500 (tier n/a, not affected by anti-farm).

Combo ranks: C 0 hits ×1.0, B 10 hits ×1.1, A 20 hits ×1.25, S 30 hits ×1.5. Other modifiers: sneak +25% XP (×1.25), Perfect Dodge +25%, Balloon reflect +50%, anti-farm `max(0.4, 1 - 0.1 × (level - tier))`, level cap 10. Level curve `xpForLevel(L) = 40L + 10L²` (LV 2 at 50, LV 4 at 380, LV 6 at 1150, LV 8 at 2520 cumulative XP).

Willpower (Conqueror's Burst threshold 30): Marine Grunt 12 → KO (<15); Clown Pirate 18, Cannon Crew 22, Fishman Brawler 26, Shield Guard 30 → stunned 2.6 s (15–30); Blade Assassin 60, Seastone Hunter 80 → unaffected (>30); all bosses → `Infinity`, unaffected.

Gear stamina/timers after v3: Gear 2 6/s (no fixed timer; 100 stamina = 16.7 s); Gear 3 8 s cap, 4/s; Gear 4 11 s cap, 6.5/s, 12 s Tarnished; Gear 5 25 s cap, **4/s** (v3 change from 5/s), 5 s exhaustion; Seastone 4 s lock, 0 drain.

## 5. Measured Numbers

**Gear timings (scenario 7, measured with simulated time):**
- Gear 2 speed: 8.19 u/sim-s (Gear 1) vs 12.37 (Gear 2); gatling ticks/sim-s 8.33 vs 11.67; sampled tick interval 0.12 s vs 0.09 s (code sets 0.12 s vs 0.07 s; the 1 s sampling window includes the attack start/end, so the true per-tick interval is shorter than the sampled average); walk drain 6.00 stamina/sim-s.
- Seastone: lock 4 s (3.4 s remaining after 1 s sample), drain 0/sim-s, Gear 2 blocked, unlocks after expiry.
- Gear 3: start timer 7.95 s, drain 4/sim-s, measured duration 8.10 s, penalty after timer 0.
- Giant Smash: shrink weak timer 3.87 s at first sample, measured total 4.13 s, penalty after 0, reverts to Gear 1.
- Gear 4: start timer 10.95 s, measured duration 11.00 s, Tarnished 11.95 s (12 s), stances bounce→snake→tank→bounce, Gear 4 blocked during Tarnished.
- Gear 5: start timer 24.95 s, drain 4/sim-s, landing bounce 1, measured duration 25.05 s, exhaustion 4.88 s remaining at check.

**FPS (scenario 18, 800×500, headless Edge with software rendering — NOT a GPU measurement):**

| Scene | Avg FPS | Min FPS | Samples |
|---|---|---|---|
| Island 1 | 40.6 | 34.3 | 5 |
| Island 2 | 24.2 | 22.9 | 5 |
| Island 3 | 20.7 | 20.4 | 6 |
| Island 4 | 20.1 | 20.1 | 5 |
| Island 5 | 20.0 | 20.0 | 5 |
| Island 6 | 20.0 | 20.0 | 5 |
| Camp fight (Island 1) | 20.0 | 20.0 | 6 |
| Boss fight (Island 1) | 20.0 | 20.0 | 7 |

Note: this environment uses software rendering, which is slow; the 20 FPS floor looks like a renderer/rAF bound, not a gameplay-logic bound. These numbers are only useful as a relative software-rendering baseline. No LOD/pixel-ratio changes were made because the under-30 rule targets mid-range hardware and this was not a hardware test; please re-measure on real hardware. NOT VERIFIED on a GPU.

**Memory / disposal:**
- Scenario 11 voyage: geos 254 → 188, textures 1 → 1, programs 9 → 9.
- Scenario 17 (5 rounds loading Islands 1–6 = 30 loads): average geos round 1 252.2 → round 5 252.2; textures 1 → 1; maximum geos 320; maximum textures 1. Bounded.

**XP pacing (derived from the verified XP table and camp counts; NOT measured by a scripted normal-speed full clear):**
- Island 1 +396 XP (cumulative 396 → LV 4, Gear 3 unlock at 380 ✓)
- Island 2 +506 (cumulative 902 → LV 5)
- Island 3 +596 (cumulative 1498 → LV 6, Gear 4 unlock at 1150 ✓)
- Island 4 +698 (cumulative 2196 → LV 7)
- Island 5 +766 (cumulative 2962 → LV 8, Gear 5 unlock at 2520 ✓)
- Island 6 +984 (cumulative 3946 → LV 9)
- Boss XP is included (150/200/250/300/350/500); Hard adds one extra campmate per camp, which raises totals slightly.

**Stamina/Haki economy:** Gear 2 lasts 16.7 s from 100 stamina at 6/s (no timer); Gear 5 lasts the full 25 s timer from 100 stamina at 4/s (measured 25.05 s); Gear 3 and Gear 4 are timer-capped before stamina runs out (8 s vs 25 s, 11 s vs 15.4 s). Gear 5 duration is reduced by 4 s for every 16 stamina spent on attacks/dashes (or 6 s for a 24-stamina Bazooka). Haki economy was not scripted in v3 — NOT VERIFIED beyond existing smoke coverage.

## 6. Remaining Known Issues / Not Verified This Round

- Camp clear times, full-island clear times and boss kill times in Normal and Hard, and damage taken per camp fight at each gear, were not captured by the harness → NOT VERIFIED.
- Haki economy (Conqueror's Burst cost vs regen; Armament duration) was not scripted → NOT VERIFIED.
- Gap 4 curved-punch guard bypass and Bazooka launch-stretch/sling are implemented but not separately scripted; wall rebound for Gear 4 Bounce is CODE-INSPECTED only.
- Landmarks for all 6 themes are not individually screenshot-toured; only code-inspected plus whatever is visible in normal gameplay screenshots.
- Hardware GPU FPS is unknown; all FPS numbers are software-rendered.
- Software rendering slows game time relative to wall time (`MAX_FRAME_DT = 0.05`); the harness now measures with `simTime`, but `npm run test:play` takes about 8–9 minutes on this machine (scenario 7 alone ~170 s).

## 7. Updated Recommended Cleanups Outside `luffy-app/` (not performed)

Same list as v2 (still untouched): delete the root duplicate `node_modules/`, stale root `dist/`, unused `freebuff-sites-build/`, the root Vite prototype files (`src/`, `package.json`, `vite.config.ts`, `index.html`) and `luffy-3d-prototype.html` once `luffy-app/` is the single source; archive superseded root prompt/planning documents; leave `site.json`, `deploy-manifest.json` and `worker.js` alone unless hosting changes.

---

# Luffy 3D — v4 Audit Fixes

Date: 2026-12-22.

- Quality: Auto/High/Medium/Low profiles, saved in localStorage, Scenario 21 covers profiles, persistence, and Auto downgrade under CPU throttling.
- Fixed Auto quality toast overwriting level-up and other gameplay toasts.
- Fixed endless marine reinforcement chain; reinforcement IDs now include the caller ID.
- Moved CI to repository root `.github/workflows/ci.yml`, Node 22, working directory `luffy-app`.
- Ship Settings panel updates labels in place; Reduce Motion can toggle on and off; M key mute persists in audio settings.
- Keyboard input ignores save text fields; P cannot unpause while a panel is open.
- Bounty rank/rematch bonus now persists after reload; imported level is capped at 10.
- Rematch/rush state resets on return to title and save reset; reduce-motion and quality reset in memory.
- Boss slam/burst callbacks fire once per attack (state timer zero check).
- Player damage popup uses actual HP lost for both melee hits and projectiles.
- BossFactory uses a narrow typed host interface; Marine Vice Admiral fallback HP aligned to 620.
- Current play suite has 21 scenarios (earlier v3 notes above describe the 19-scenario run).

---

# Luffy 3D — HUD CSS Sync Fix

Date: 2026-12-22.

- Root cause: `HUD.ts` markup was refactored to new class names (`.status-row`, `.stat-chip`, `.progress-row`, `.top-right`, `.cooldowns`, `.stage-label`, `.objective`, `.enemy-state`, `.vignette`, `.boss-name`), but `styles.css` only styled the old `.hud-top-left` / `.hud-top-right` names. The gameplay HUD stacked unstyled on desktop and mobile.
- Added styles for the current HUD markup, including minimap, status bars, level bar, cooldowns, enemy panel, boss bar, objective, and bottom controls.
- Added responsive HUD rules for phones and short landscape screens; updated Scenario 19 to assert the current HUD selectors stay in view with no overlaps.
- Verified: typecheck, build, smoke, Scenario 19 (1280x720, 390x844, 844x390), and local visual check of gameplay on desktop and mobile.

---

# Luffy 3D — v5 Audit (2026-12-23)

Scope: audit of changes made by other agents (flat repo layout, HUD CSS, instanced particles, ocean normals, level JSON) plus optimization, lore matching, bugs, codebase, and hygiene checks.

## Findings and fixes

| # | Area | Finding | Fix |
|---|---|---|---|
| 1 | Hygiene | `freebuff-sites-build/manifest.json` and `worker.js` were all NUL bytes (corrupt deploy folder) | Restored manifest JSON and worker copy from root `worker.js` |
| 2 | Hygiene | `freebuff-sites-build/assets/` was stale (old JS `index-lQnm3bXe.js`); `dist/` older than source | Rebuilt with Vite and synced `dist/` to `freebuff-sites-build/assets/` (old hashed files removed) |
| 3 | Hygiene | Empty leftover `luffy-app/` folder after flatten | Removed |
| 4 | Hygiene | `index.html` had `lang="tr"` while every UI string is English | Changed to `lang="en"` |
| 5 | Bug | `importSave()` dropped `bossGear5Awakened` (Gear 5 unlock lost on save import) | Pass the saved flag into `migrateProgress` |
| 6 | Bug | `resetSave()` did not clear `bossGear5Awakened`, so Gear 5 stayed unlocked at LV 1 after reset | Clear the flag in `resetSave()` |
| 7 | Bug | Hard mode boss tempo was lost on res pawn (`respawn()` restored unscaled `initialSmConfig`) | Added `Enemy.applyTempoScale()`, scales config and initial config; used by `Game` for hard mode |
| 8 | Bug | `InputManager` drag-orbit check `pointerId === activePointers.size - 1` was wrong (multi-pointer drifting/stuck drag) | Track the pointer that started the drag (`dragPointerId`) |
| 9 | Bug | `TouchControls` used one shared 50 ms debounce for all buttons, so two fingers pressing two buttons at once dropped the second press | Per-button debounce |
| 10 | Bug | Some camp/boss spawns on Islands 1, 2, 4, 6 sit just outside `isLandAt()`, so water hazard could start inside a camp | Added `isSafeGroundAt()` (land + camp circles + boss arena) used by the water hazard check |
| 11 | Bug | Island 6 lore says fishmen fight harder near the water, but the damage rule excluded theme `final` | Rule now includes theme `final` |
| 12 | Bug | `player.gear5Awakened` was cleared by `Player.reset()` on island load and save import (HUD lost "AWAKENED G5") | Restore from `bossGear5Awakened` in `loadIsland()` and `importSaveText()` |
| 13 | Lore | `IslandLore` boss names did not match boss display names (`Dockside Brute` vs Captain Brute; `Vice Admiral` vs Marine Vice Admiral) | Aligned to `Captain Brute` and `Marine Vice Admiral` |
| 14 | Lore | `MoveCatalog`: typo "inflame" and duplicate `V (G3)` entry (Giant Pistol + G3 Giant Pistol Slam) | "inflate"; duplicate entry removed |
| 15 | Optimization | `ParticleSystem.commitInstances()` allocated `new THREE.Quaternion()` per particle per frame | Cached identity quaternion; removed unnecessary `vertexColors` (instance colors work without it) |
| 16 | Optimization | `CameraRig` occlusion created an array per obstacle per frame | Allocation-free slab test on X/Y/Z |
| 17 | Optimization | HUD rebuilt all overhead HP bars and floating texts with `replaceChildren()` + `createElement()` every frame | Pooled DOM nodes; update in place; hide unused |
| 18 | Optimization | HUD wrote ~15 `textContent`/dataset values every frame even when unchanged | `setText()` guard and dataset guards |
| 19 | Optimization | `Game.fixedUpdate()` allocated a new `TouchQueue` every tick | Two queues swapped and reset in place |
| 20 | Optimization | `VoyageDirector.updateDom()` ran 8 `querySelector()` calls per tick | Cached all overlay node references |
| 21 | Optimization | `Projectile` allocated a `Vector3` per knife throw | Module-level temp vector |
| 22 | Optimization | Music interval and AudioContext kept running while tab was hidden | `AudioSystem.setPageHidden()` stops music and suspends context; called from visibility handler |
| 23 | General | Dead HUD code: hidden `Next Island` button (wired to hardcoded island 2), hidden end bounty, unused `lastComboRank` | Removed button and field; end poster now shows bounty; removed unused code |
| 24 | General | Dead fields `Game.container`, `islandStartXpTotal`, `projOut`; duplicated hard-mode comment | Removed / tidied |
| 25 | General | `rematch` snapshot was built every frame even when the Wanted panel was closed | Build only when `panel === 'wanted'` |

## Not changed (noted)

- `Game.ts` is still a large orchestrator (~2350 lines). Splitting it needs a separate refactor with full play-test coverage; not done here.
- Camp circles near the coast sat on the beach slope visually; fixed in a later change (terrain is now level under camp circles and the boss arena, same zones as `isSafeGroundAt`; flat pad of about one grid cell plus a short blend to the beach slope; `ArenaBuilder.ts`).
- Island 3 lore mentioned Sea-Prism Stone nets; fixed in a later change (diamond-mesh net panels with posts on open edges of the 8 camp platforms and boss platform; `ArenaBuilder.ts`, cove only, instanced meshes, walkways stay open).
- Production (`https://luffy-3d.freebuff.site`) was redeployed after v5 with the current build (`index-CXO_uDLw.js`, `index-BAWd0jQ6.css`, `three-CaWbGu_A.js`). Live HTML and all three assets match local `dist/` by SHA-256.

## Verification

- `npm run typecheck` — PASS
- `npm run build` — PASS (`dist/index.html` 0.86 kB, `index-BAWd0jQ6.css` 41.71 kB, `index-CXO_uDLw.js` 286.26 kB, `three-CaWbGu_A.js` 496.85 kB)
- `npm run test:smoke` — PASS (0 console errors; title, settings, voyage, Islands 1-6, touch layout, Armament toggle)
- `npm run test:play -- --only=16` — PASS (save migration, corrupt save, blocked storage)
- `npm run test:play -- --only=19` — PASS (1280x720, 390x844, 844x390; no overlaps or out-of-view HUD/touch elements; corner clamps)
- `dist/` and `freebuff-sites-build/assets/` are byte-identical (`diff -r` clean); `freebuff-sites-build/manifest.json` and `worker.js` restored and valid JSON/JS.
- Full 21-scenario play test was NOT re-run after v5.

---

# Luffy 3D — v6 Audit Hardening (2026-12-24)

Scope: hardening pass over combat edge cases, save import, memory allocations, and disposal; follows the v5 audit. All code changes are in project root `src/`.

## Findings and fixes

| # | Area | Finding | Fix |
|---|---|---|---|
| 1 | Bug | `Enemy.receiveHit()` could apply haki, hit-stop, and feedback on 0/NaN damage (armor multiplied down to 0) | Early return `{ applied: false, ..., sneak: false }` for non-finite or `<= 0` damage; `HitResult.sneak` always set explicitly |
| 2 | Bug | `CombatSystem` computed sneak from `enemy.state === 'IDLE' \|\| 'RETURN'`, so hitting a returning enemy counted as a sneak attack; single source of truth is `res.sneak` (IDLE only) | Removed local `wasIdle`; both melee and projectile paths use `res.sneak ?? false` |
| 3 | Bug | `Player.takeDamage()` did not guard non-finite/negative incoming damage | Clamp to 0 before applying |
| 4 | Bug | `Player.updateGatling()` reset `gatlingTickTimer = 0` on tick, losing excess ticks on a large `dt` | `while (gatlingTickTimer >= tick)` drains remainder |
| 5 | Bug | `CombatSystem` hit-stop could be non-finite; reflected projectiles with ~zero velocity normalized to a zero vector | Guard `hitStop` with `Number.isFinite`; fallback direction `(0, 0, -1)` |
| 6 | Bug | `Collision.clampToArena()` could produce a negative clamp bound when radius > arena | `Math.max(0, arenaRadius - radius - 0.65)` |
| 7 | Bug | `SaveStore.importSave()` accepted saves without a numeric `version` and rejected legacy saves that had `totalKos` but no `xpTotal` | Require numeric `version <= SAVE_VERSION`; accept finite `xpTotal` or `totalKos` |
| 8 | Bug | Conqueror's Burst 2.6 s STAGGER was shortened to `staggerDuration` (~0.3 s) when the old stun hold was removed | Hold STAGGER only while `stunTimer > 0`; shield-break staggers (`stunTimer = 0`) still use `staggerDuration` |
| 9 | Hygiene | `Game.container` field was reintroduced with `void this.container` and no comment, looking like dead code | Kept (dev-only `testHooks.getDisposeDiagnostics()` reads `g.container.classList`) and documented with a comment; removing it broke play scenario 20 |
| 10 | Hygiene | `Player.lerpAngle` duplicated `Enemy.lerpAngle`; `ShipModel` had dead `void speedFactor`; `OceanSurface.dispose()` double-disposed foam geometry/material already owned by `group` | Import shared helper, remove void-suppression, rely on `disposeObject3D(this.group)` |
| 11 | Disposal | `BossFactory.spawn()` left a prior `activeBoss.root` undisposed if replaced directly | Detach and `disposeObject3D()` previous active boss root |
| 12 | Optimization | HUD allocated overhead-bar and floating-text DTO objects every frame | Two reusable item pools in `Game.render()` (`overheadBarItemPool`, `floatingTextItemPool`) |
| 13 | Optimization | `ParticleSystem` allocated `Particle` objects, `Vector3`s, and `Color`s per burst | `particlePool` reuses particle objects and their vectors; `clearActive()` returns to pool; `dispose()` clears pool |
| 14 | Optimization | `InputManager` allocated a pointer object per pointer event and a delta object per `consumeMouseDelta()` | Mutate existing pointer objects in place; reuse `mouseDeltaOut` |
| 15 | Optimization | `OceanSurface` recomputed vertex normals every frame on high quality | Every 2nd frame on medium/high, never on low |

## Verification

- `npm run build` (includes `tsc --noEmit`) — PASS (`dist/index.html` 0.86 kB, `index-BAWd0jQ6.css` 41.71 kB, `index-Dhto56nP.js` 287.40 kB, `three-CaWbGu_A.js` 496.85 kB)
- `npm run test:smoke` — PASS (0 console errors; title, settings, voyage, Islands 1–6, touch layout, Armament toggle)
- `npm run test:play` — **21/21 PASS**, 0 console errors, 51 screenshots (`test-artifacts/results.json`)
- `dist/` and `freebuff-sites-build/assets/` are byte-identical (SHA-256 checked for all 4 files).
- Live site still serves v5 (`index-CXO_uDLw.js`); publishing v6 from `freebuff-sites-build` is a manual Freebuff Sites step (no deploy CLI in repo).
- No commit/push was made; v6 changes remain in the working tree.
