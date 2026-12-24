export interface CheatFlags {
  godMode: boolean;
  infiniteStamina: boolean;
  infiniteHaki: boolean;
  oneHitKill: boolean;
  noWaterHazard: boolean;
  maxLevel: boolean;
  allGears: boolean;
  speedBoost: boolean;
}

export const DEFAULT_CHEATS: CheatFlags = {
  godMode: false,
  infiniteStamina: false,
  infiniteHaki: false,
  oneHitKill: false,
  noWaterHazard: false,
  maxLevel: false,
  allGears: false,
  speedBoost: false,
};

const STORAGE_KEY = 'luffy-cheats-v1';
const DEVICE_KEY = 'luffy-device-id';

export function getDeviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = 'dev-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

export class CheatSystem {
  flags: CheatFlags = { ...DEFAULT_CHEATS };
  private apiBase: string;

  constructor(apiBase = 'https://luffy-cheat-api.enispolat64.workers.dev') {
    this.apiBase = apiBase;
    getDeviceId(); // ensure device id exists
    this.load();
  }

  private load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) Object.assign(this.flags, JSON.parse(raw));
    } catch {}
  }

  private save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.flags)); } catch {}
  }

  setFlag<K extends keyof CheatFlags>(k: K, v: boolean) {
    this.flags[k] = v;
    this.save();
  }

  hasAny() { return Object.values(this.flags).some(Boolean); }

  async redeem(code: string): Promise<{ ok: boolean; message: string; cheats?: string[] }> {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) return { ok: false, message: 'EMPTY CODE' };
    // Client-side mock verification for known codes (backend replaces this).
    const MOCK: Record<string, (keyof CheatFlags)[]> = {
      'GODMODE': ['godMode'],
      'STAMINA': ['infiniteStamina'],
      'HAKI': ['infiniteHaki'],
      'ONEHIT': ['oneHitKill'],
      'NOWATER': ['noWaterHazard'],
      'MAXLEVEL': ['maxLevel'],
      'ALLGEARS': ['allGears'],
      'SPEED': ['speedBoost'],
      'EVERYTHING': ['godMode','infiniteStamina','infiniteHaki','oneHitKill','noWaterHazard','maxLevel','allGears','speedBoost'],
    };
    const cheats = MOCK[trimmed];
    if (!cheats) {
      // Try remote API if configured.
      if (this.apiBase) {
        try {
          const res = await fetch(`${this.apiBase}/redeem`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code: trimmed, deviceId: getDeviceId() }),
          });
          const data = await res.json();
          if (data.ok && Array.isArray(data.cheats)) {
            for (const c of data.cheats) if (c in this.flags) (this.flags as any)[c] = true;
            this.save();
            return { ok: true, message: 'CODE ACCEPTED', cheats: data.cheats };
          }
          return { ok: false, message: data.message || 'INVALID CODE' };
        } catch {
          return { ok: false, message: 'NETWORK ERROR' };
        }
      }
      return { ok: false, message: 'INVALID CODE' };
    }
    for (const c of cheats) this.flags[c] = true;
    this.save();
    return { ok: true, message: 'CODE ACCEPTED', cheats };
  }
}
