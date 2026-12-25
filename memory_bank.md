# Luffy 3D — Memory Bank (Brain)

## Project Identity
- Name: Luffy 3D — Grand Line Brawler
- Path: `C:\Users\Enis Polat\Documents\Luffy Game Web`
- Repo: `enis1enis2/luffy-3d-grand-line-brawler` (main)
- Stack: Vite + Three.js + TypeScript, Node 22, PowerShell
- Target: Core i3 integrated graphics, 1080p/4K, 10–20 touch points, fill-rate budget

## Repos (deployed)
| Name | Purpose | URL |
|------|---------|-----|
| luffy-3d-grand-line-brawler | Main game (client) | github.com/enis1enis2/luffy-3d-grand-line-brawler |
| luffy-cheat-api | Cheat API Worker + KV | github.com/enis1enis2/luffy-cheat-api |
| luffy-cheat-console | Cheat console site (GitHub Pages) | github.com/enis1enis2/luffy-cheat-console |
| luffy-multiplayer | Multiplayer Worker + Durable Objects | github.com/enis1enis2/luffy-multiplayer |

## Live Endpoints
- Cheat API: https://luffy-cheat-api.enispolat64.workers.dev (`/redeem`, `/issue`, `/grant`, `/logs?token=`, `/auth/login`, `/auth/register`)
- Cheat console: https://enis1enis2.github.io/luffy-cheat-console/
- Multiplayer API: https://luffy-multiplayer.enispolat64.workers.dev (WebSocket `?room=CODE&mode=coop\|pvp`)

## Session Summary (2026-12-24 → 2026-12-25)

### Done — Audit & Hardening (previous session, carried forward)
- 17 optimization + 14 correctness + 0 lore + 4 hygiene fixes applied
- v6 audit hardening: Conqueror STAGGER protection, Game.container dev-only testHook, ParticleSystem clear/dispose, CombatSystem indentation
- Build: `npm run build` PASS, typecheck PASS, smoke PASS, play 21/21 PASS
- REMATCH button fixed: gate only applies to BOUNTY RUSH, not REMATCH (`src/Game.ts:844`)

### Done — Cheat Code System
- `src/systems/CheatSystem.ts`: device id (localStorage `luffy-device-id`), mock codes (GODMODE, STAMINA, HAKI, ONEHIT, NOWATER, MAXLEVEL, ALLGEARS, SPEED, EVERYTHING), remote redeem via API
- `src/ui/HUD.ts`: CODE button (bottom-right), shows device ID in prompt, `onSubmitCode` callback
- `src/Game.ts`: `submitCode()`, cheat flags applied each frame (godMode refills hp/stamina/haki, maxLevel→99, allGears→5)
- `cheat-api/index.js`: KV-backed `/redeem`, `/issue`, `/grant`, CORS, `/auth/login`, `/auth/register` (salted SHA-256), `/logs` (issues/redeems, auth-gated, 200-entry cap)
- `cheat-site/index.html`: login/register, cheat picker, code generation, monitor panel (generated + redeemed logs)
- All 4 repos pushed; worker deployed

### Done — Multiplayer (v1)
- `multiplayer-api/index.js`: Durable Object `Room` (WebSocket relay, host election, lobby create/join, mode handshake), `sim.js` (server-authoritative combat sim: movement, arena clamp, melee hit detection, damage, knockback, kill, 20 Hz state broadcast)
- `src/multiplayer/NetworkClient.ts`: WebSocket connect/send/receive, welcome (id, host, mode), player-joined/left/state messages
- `src/multiplayer/RemotePlayer.ts`: interpolated remote player rendering (capsule mesh, lerp position/rotation)
- `src/multiplayer/ServerCombatSim.ts`: TS port of server sim for typecheck/build
- `src/multiplayer/PeerConnection.ts`: WebRTC P2P signaling via room DO (offer/answer/ICE candidates, data channel)
- `src/Game.ts`: MP button → room code + mode (coop/pvp), `multiplayerActive`, `pvpMode`, remote player sync, PvP respawn (no defeat screen)
- `src/ui/HUD.ts`: MP button, mode prompt
- Worker deployed at https://luffy-multiplayer.enispolat64.workers.dev

### Done — Tests (vitest)
- `vitest.config.ts`, `npm test` script added
- `tests/Progression.test.ts` — XP curve, bounty, gear unlocks, anti-farm floor, migration
- `tests/EncounterRules.test.ts` — camp clearing, nearest enemy, objective selection, boss gate states
- `tests/Collision.test.ts` — obstacle push, platform grounding, arena clamp, segment distance
- `tests/MoveCatalog.test.ts` — move validation/grouping/gear tagging
- `tests/CheatSystem.test.ts` — mock code redemption, persistence, reload, device ID
- `tests/NetworkClient.test.ts` — WS URL, welcome parse, state relay, send guard
- `tests/CombatSystem.test.ts` — kill, dormant/dead skip, seastone reduction, Tidal Emperor shield, no-attack, lightning immunity
- 44 tests pass, typecheck clean, build clean

### Regressions Fixed (this session)
- REMATCH gate: only BOUNTY RUSH requires cleared island
- Device ID blank → `CheatSystem` constructor now calls `getDeviceId()`
- Cheat console CORS → added `Access-Control-Allow-Origin: *` to `corsHeaders()`
- Redeem 500 → missing `const { code, deviceId } = await request.json()` in `/redeem`
- Worker deploy assertion → retry fixed it
- Multiplayer Worker DO export → `export class Room`
- CombatSystem test `receiveHit` guard → `over.alive ?? true`, `over.dormant ?? false`
- Tidal Emperor shield logic → only Gear 5 breaks gear5ShieldUp

## Next Steps (not yet done)
- Publish v6 to live site (awaits manual Freebuff Sites step)
- Commit/push only when user requests (last push done for multiplayer + tests)
- Server-auth sim: fully wired into Game.ts host path (currently sim runs in DO, client still host-authoritative for local logic)
- P2P: signaling module built, not yet integrated into Game.ts
- Co-op island differentiation: mode handshake done, co-op uses normal island, PvP uses fresh arena no enemies
- Brain update: this file + Last-Session.md

## Key Files
- `src/Game.ts` — main game loop, multiplayer integration, cheats, rematch
- `src/ui/HUD.ts` — HUD, CODE/MP buttons, wanted board, callbacks
- `src/systems/CheatSystem.ts` — cheat flags, device id, redeem
- `src/systems/Progression.ts` — XP, bounty, gear unlocks, migration
- `src/systems/EncounterRules.ts` — camps, boss gate, objective
- `src/systems/Collision.ts` — obstacle resolve, arena clamp, segment distance
- `src/systems/MoveCatalog.ts` — move list
- `src/systems/SaveStore.ts` — save/load, cleared islands, progress
- `src/multiplayer/NetworkClient.ts` — WS client
- `src/multiplayer/RemotePlayer.ts` — remote player render
- `src/multiplayer/ServerCombatSim.ts` — TS server sim
- `src/multiplayer/PeerConnection.ts` — WebRTC P2P
- `multiplayer-api/index.js` + `sim.js` — DO room + server sim
- `cheat-api/index.js` — cheat Worker + KV
- `cheat-site/index.html` — cheat console

## Commands
- `npm run typecheck` — tsc --noEmit
- `npm run build` — tsc + vite build
- `npm test` — vitest run
- `npm run test:smoke` — node scripts/smoke.mjs
- `npm run test:play` — node scripts/play.mjs (21 scenarios, ~8–10 min)
- `npm run dev` — vite dev server

## Rules (from Kurallar.md)
- Code changes in project root; no code/screenshots/build artifacts in vault
- After changes: typecheck + build; test if needed
- No commit/push without explicit user request
- dist/, freebuff-sites-build/, test-artifacts/ are generated; don't edit manually
- `// DECISION:` markers are authoritative; don't change silently
