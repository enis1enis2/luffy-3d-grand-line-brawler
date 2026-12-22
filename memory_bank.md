# Memory Bank — Luffy 3D Game Web

## Project Overview
- **Name:** Luffy 3D — Grand Line Brawler
- **Workspace root:** `C:\Users\Enis Polat\Documents\Luffy Game Web`
- **Canonical source:** `luffy-app/` (Vite SPA, root is hosting/static wrapper)
- **Live deployment:** `https://luffy-3d.freebuff.site/` (siteId: `e0d76998-b997-459f-89b1-5b16d2a4f68f`)
- **Not a git repo initially** — `git init` performed at workspace root; no commits yet
- **Session history:** `C:\Users\Enis Polat\session-21f0d076-71b0-44df-bb2c-ac8d26c79306.md`

## Repository Layout
```
README.md                 # Root README (hosting/deploy docs)
index.html                # Root shim (decoy entry — Vite ignores it)
package.json              # Root package
tsconfig.json             # Root TS config
vite.config.ts            # Points root at luffy-app/, output to dist/
.gitignore                # node_modules/, dist/, luffy-app/node_modules/, luffy-app/dist/,
                          # luffy-app/test-artifacts/, .freebuff/, archive/
archive/                  # Old root prototype (do not edit)
.freebuff/                # Freebuff hosting metadata
freebuff-sites-build/     # Generated hosting assets (do not hand-edit)
dist/                     # Built output (gitignored)
node_modules/             # (gitignored)
luffy-app/                # Canonical Vite game source
  src/
    main.ts               # Entry
    Game.ts               # Main orchestration (~2280 lines)
    entities/
      Enemy.ts            # Base enemy: HP, states, receiveHit, alert(), wake(), leash
      CaptainBrute.ts     # Island 1 boss (stagger-reduction fix)
      ShieldGuard.ts      # Shield enemy (HitResult damageDealt)
      TidalEmperor.ts     # Island 6 boss (HitResult damageDealt, gear5 shield)
      MarineGrunt, CannonCrew, ClownPirate, FishmanBrawler, FishmanCaptain,
      MarineOfficer, SeastoneHunter, StormCaptain, BladeAssassin
    ai/
      EnemyStateMachine.ts # IDLE/ALERTED/CHASE/WINDUP/ATTACK/RECOVER/STAGGER/RETURN
    systems/
      CombatSystem.ts     # Damage application, resistance, hit-stop, Haki gain
      Progression.ts      # Boss table, XP, unlocks
      SaveStore.ts        # Save/load/export/import/reset
      AudioSystem.ts      # Music/SFX gates
      IslandLore.ts       # Island metadata
      MoveCatalog.ts      # Canon moves
    levels/
      ArenaBuilder.ts     # Scene/lighting build (lighting state reset fix)
    ui/
      HUD.ts              # HUD DOM, ISLAND_LABELS, route map
    test/
      testHooks.ts        # Test API (damageEnemy, killAllInCamp, killBoss, teleportPlayer)
  scripts/
    smoke.mjs             # Smoke test harness (boot, title, HUD, islands, touch)
    play.mjs              # 21-scenario play test
  .github/workflows/ci.yml # CI: typecheck → build → smoke
  CHANGELOG-NEXT.md       # Pending changelog (Gear 5 drain: 5/s → 4/s)
  README.md               # Canonical source README (commands, source layout)
  vite.config.ts          # Vite config (root: luffy-app/)
  tsconfig.json           # TS config
```

## Key Source Files
| File | Purpose |
|------|---------|
| `luffy-app/src/Game.ts` | Main game loop, enemy spawning, group alert, boss gates, dispose/pagehide |
| `luffy-app/src/entities/Enemy.ts` | Base enemy class (~537 lines): states, HP, receiveHit, alert, wake, leash, return-home cooldown |
| `luffy-app/src/entities/CaptainBrute.ts` | Island 1 boss, stagger-reduction fix |
| `luffy-app/src/entities/ShieldGuard.ts` | Shield enemy, HitResult with damageDealt |
| `luffy-app/src/entities/TidalEmperor.ts` | Island 6 boss, HitResult with damageDealt |
| `luffy-app/src/systems/CombatSystem.ts` | Damage flow, resistance, hit-stop, Haki, reflected projectiles |
| `luffy-app/src/systems/Progression.ts` | Boss table, XP, gear unlocks |
| `luffy-app/src/levels/ArenaBuilder.ts` | Scene/lighting construction, module-level lighting reset |
| `luffy-app/src/ui/HUD.ts` | HUD, ISLAND_LABELS (clean names, no duplicate numbering) |
| `luffy-app/src/test/testHooks.ts` | Test API exposed via `window.__luffyTest` |

## Applied Fixes (from project_audit_report.md)

### Enemy.ts (`luffy-app/src/entities/Enemy.ts`)
1. **`receiveHit` state gating** (`src/entities/Enemy.ts:248`): Only forces `ALERTED` when transitioning from `IDLE` or `dormant`. Enemies in `RETURN` keep going home (don't interrupt leash return). Enemies in `CHASE`/`ATTACK`/`WINDUP`/`RECOVER`/`STAGGER` keep their state to prevent perpetual-stunlock from fast attacks (e.g. Gatling).
2. **`HitResult.damageDealt`** (`src/entities/Enemy.ts:253`): Added `damageDealt` field to all `receiveHit` return paths (`{ applied, blocked, shieldBroken, killed, damageDealt }`).
3. **`alert()` state gating** (`src/entities/Enemy.ts:170`): Only forces `ALERTED` when state is `IDLE`. Rejects calls on `CHASE`/`RETURN`/`ALERTED`/other states.
4. **`_returnHomeCooldown`** (`src/entities/Enemy.ts:67,172,322,375`): 2-second cooldown after `RETURN→IDLE` transition during which `alert()` cannot re-alert. Prevents group alert from immediately re-aggroing a freshly-homed enemy. Decremented each frame in `update()`.
5. **Leash logic** (`src/entities/Enemy.ts:348-360`): `RETURN` state excluded from leash timer updates — `leashOutTimer` doesn't change during return home.

### CaptainBrute.ts (`luffy-app/src/entities/CaptainBrute.ts`)
- **Stagger-reduction reachability**: Captures `wasStaggered` before calling `super.receiveHit()` so the stagger-reduction branch is reachable (previously `super.receiveHit()` consumed the stagger state before the subclass could check it).

### CombatSystem.ts (`luffy-app/src/systems/CombatSystem.ts`)
- **`onEnemyHit`**: Uses `res.damageDealt` (actual HP delta) instead of pre-resistance `damage` for knockback/Haki calculations.
- **`onPlayerHit`**: Passes post-resistance `actualDmg` instead of raw `damage`.
- **Reflected projectiles**: Include shield-blocked feedback, Tidal Emperor scale multiplier, Seastone armor reduction, Haki gain, and hit-stop.

### ShieldGuard.ts / TidalEmperor.ts
- Added `damageDealt: 0` to all `HitResult` return paths where shield blocks damage (`{ applied: false, blocked: true, shieldBroken: false, killed: false, damageDealt: 0 }`).

### ArenaBuilder.ts (`luffy-app/src/levels/ArenaBuilder.ts`)
- **Module-level lighting reset**: Resets `lightingInitialized`/`sunLight` when scene was cleared between builds, preventing stale lighting state on remount.

### Progression.ts (`luffy-app/src/systems/Progression.ts`)
- Fixed stale boss-table comment.

### Game.ts (`luffy-app/src/Game.ts`)
- **`dispose()` wired to `pagehide`**: Added `handlePageHide`, `addEventListener('pagehide', ...)` / `removeEventListener('pagehide', ...)` so resources are cleaned up on page navigation/close.
- **Group alert `alert()` call** (`src/Game.ts:2001`): Passes `this.player.position` to `other.alert()` (currently unused by `alert()` but documents intent).

### CHANGELOG-NEXT.md (`luffy-app/CHANGELOG-NEXT.md`)
- Gear 5 drain: `5/s` → `4/s` in two places (lines 73, 149).

### README.md (root)
- Added `index.html` to root file listing: root shim present for static-host detection; Vite ignores it (`root: 'luffy-app'`) and builds from `luffy-app/index.html`.

## Test Results

### Typecheck
```
npm run typecheck  # tsc --noEmit — PASS
```

### Build
```
npm run build  # vite build — PASS (dist/ output)
```

### Smoke Test
```
npm run test:smoke  # PASS — boot, title, HUD, cold-open voyage, Islands 1-6,
                    # mobile touch layout, touch Armament toggle,
                    # zero console errors
```

### Play Test (21 scenarios)
- Scenarios 1–2: PASS
- **Scenario 3 (Group alert and leash return): FAIL** — Pre-existing issue: reinforcement enemy (`c6_reinforcement_0_marine_grunt`) oscillates ALERTED/CHASE every tick through an unidentified code path. `alert()` correctly rejects non-IDLE states and respects the 2s cooldown, but `forceState('ALERTED')` is still being called on CHASE-state reinforcement from an unknown source. This failure existed before the audit fixes were applied.
- Scenarios 4–21: Not yet run (blocked by scenario 3 failure in sequential runner)

## Git Status
- `git init` performed at workspace root
- Committed: `30a1c0d` (root-commit) — 78 files, 22,555 insertions
  - All audit fixes applied
  - `.gitignore` covers node_modules/, dist/, test-artifacts/, .freebuff/, archive/
  - `memory_bank.md` included in commit, `*.local`, `.luffy-cache/`

## Pending Work
1. **Scenario 3 investigation**: Identify why `c6_reinforcement_0_marine_grunt` oscillates ALERTED/CHASE every tick. `forceState('ALERTED')` callers audited: `EnemyStateMachine.update()` (IDLE→ALERTED only), `Enemy.wake()` (dormant only), `Enemy.alert()` (IDLE only, with cooldown), `Enemy.receiveHit()` (IDLE/dormant only). None explain CHASE→ALERTED.
2. **Run remaining play scenarios** (4–21) once scenario 3 is resolved.
3. **Create git commit** with all audit fixes.
4. **Deploy to Freebuff** (root `index.html`/`vite.config.ts` decoy issue needs resolution — Vite `root: 'luffy-app'` builds from `luffy-app/index.html`, not root `index.html`).

## Session Files
- `C:\Users\Enis Polat\session-21f0d076-71b0-44df-bb2c-ac8d26c79306.md` — Full session transcript
- `C:\Users\Enis Polat\Downloads\project_audit_report.md` — Source audit report