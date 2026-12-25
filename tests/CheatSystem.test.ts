import { describe, it, expect, beforeEach } from 'vitest';
import { CheatSystem, DEFAULT_CHEATS } from '../src/systems/CheatSystem';

function makeStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  };
}

beforeEach(() => {
  (globalThis as any).localStorage = makeStorage();
});

describe('CheatSystem', () => {
  it('redeeming a known mock code grants cheats', async () => {
    const c = new CheatSystem('');
    const res = await c.redeem('GODMODE');
    expect(res.ok).toBe(true);
    expect(c.flags.godMode).toBe(true);
  });

  it('invalid code is rejected', async () => {
    const c = new CheatSystem('');
    const res = await c.redeem('NOPE');
    expect(res.ok).toBe(false);
  });

  it('EVERYTHING grants all cheats', async () => {
    const c = new CheatSystem('');
    const res = await c.redeem('EVERYTHING');
    expect(res.ok).toBe(true);
    expect(Object.values(c.flags).every((v) => v === true)).toBe(true);
  });

  it('flags persist to storage', async () => {
    const c = new CheatSystem('');
    await c.redeem('STAMINA');
    const stored = JSON.parse(localStorage.getItem('luffy-cheats-v1') ?? '{}');
    expect(stored.infiniteStamina).toBe(true);
  });

  it('flags reload from storage', () => {
    localStorage.setItem('luffy-cheats-v1', JSON.stringify({ ...DEFAULT_CHEATS, godMode: true }));
    const c = new CheatSystem('');
    expect(c.flags.godMode).toBe(true);
  });

  it('device id is generated and stored', () => {
    const c = new CheatSystem('');
    c.redeem('GODMODE');
    expect(localStorage.getItem('luffy-device-id')).toBeTruthy();
  });
});
