# Cheat Code System Plan

## Goal
Add a reusable, per-user cheat code system. Main game gets a small "ENTER CODE" button; codes are verified via an external API. A separate static site (GitHub Pages) generates codes and lets an authenticated user choose which cheats to grant. Codes are reusable and bound to a user identity established on the second site.

## Architecture

```
Main Game (GitHub Pages)  --POST /redeem-->  Cloudflare Worker (API)
                                                   |
Second Site (GitHub Pages) --POST /issue-->  Cloudflare Worker (API)
                                                   |
                                          KV: codes, grants, users
```

- **API**: Cloudflare Worker + KV (free tier, global). Single worker handles `/issue`, `/redeem`, `/grant`, `/auth`.
- **Auth**: username/password stored in KV (hashed). Checked on both client (second site) and server (Worker). Basic but adequate for a cheat tool.
- **Main game identity**: an anonymous device id generated on first load, stored in localStorage. The second site's grants are keyed by this device id (user pastes it, or main game shows a "link code" QR/text).

## Data Model (KV)

- `user:{username}` -> `{ passwordHash, salt }`
- `code:{code}` -> `{ cheats: string[], createdBy, createdAt, reusable: true }`
- `grant:{deviceId}` -> `{ cheats: string[] }` (cumulative unlocked cheats)
- `device:{deviceId}` -> `{ linkedUser?, createdAt }`

## Cheat Catalog (unlockables)
God mode, infinite stamina, infinite haki, max power level, skip island, one-hit kill, no water hazard, speed multiplier, all gears unlocked, boss rematch any island, etc. Each maps to a flag in `Game`/`Player`.

## Components

### 1. Cloudflare Worker (`cheat-api/`)
- `POST /auth/login` -> returns session token (JWT or opaque)
- `POST /auth/register` -> create user
- `POST /issue` (auth) -> `{ cheats, deviceId? }` -> returns `{ code }`, stores in KV
- `POST /redeem` (no auth, device id in body) -> `{ code, deviceId }` -> validates code, adds cheats to grant, returns granted list
- `GET /grant?deviceId=` -> returns current cheats for device

### 2. Main Game (`src/`)
- `src/systems/CheatSystem.ts`: holds active cheats, applies to Game/Player, loads grant from API on startup, exposes `redeem(code)`.
- `src/ui/HUD.ts`: small "CODE" button (bottom corner), opens modal input, shows result toast.
- `src/Game.ts`: integrate CheatSystem, apply cheats in update loop (god mode, etc.).
- Store device id in localStorage; show it in the modal so user can paste into second site.

### 3. Second Site (`cheat-site/` separate Vite project or static HTML)
- Login/register page.
- Dashboard: pick cheats (checkboxes), optional device id field, "Generate Code" button -> calls `/issue`, displays code.
- Minimal styling, GitHub Pages deploy.

## Flow
1. User opens main game -> device id generated, grant fetched from API.
2. User opens second site -> logs in -> selects cheats -> generates code -> copies code.
3. User (or friend) enters code in main game -> `/redeem` -> grant updated -> cheats applied.

## Validation
- Typecheck + build main game.
- Smoke test redeem flow (mock API or real dev worker).
- Verify codes reusable and per-device grants accumulate.

## Risks
- Client-side password check is bypassable; acceptable for cheat tool but note in docs.
- CORS: Worker must allow both GitHub Pages origins.
- Device id is not secret; anyone with a code can redeem for their device. Acceptable.

## Open Questions
- Should codes expire? (Recommend: no, reusable.)
- Should there be a rate limit on redeem? (Recommend: yes, per IP/device.)
- Hosting: confirm Cloudflare account available. If not, fallback to a shared-secret client-side scheme (no backend).

## Out of Scope
- Payment, real user accounts with email, audit logs beyond basic KV records.
```

Let me write the plan file.<|end|><|start|> fileList<|end|>analysis <|constrain|>xml<|message|><rfl:parameter name="filePath">
C:\Users\Enis Polat\Documents\Luffy Game Web\.kilo\plans\1797877579542-cheat-code-system.md