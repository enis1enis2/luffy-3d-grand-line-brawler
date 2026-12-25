import { describe, it, expect } from 'vitest';
import {
  xpForLevel,
  bountyForXp,
  maxGearForLevel,
  gearUnlockLevel,
  computeXpGain,
  migrateProgress,
  MAX_LEVEL,
  STARTING_BOUNTY,
} from '../src/systems/Progression';

describe('Progression', () => {
  it('xpForLevel follows 40L + 10L^2', () => {
    expect(xpForLevel(1)).toBe(50);
    expect(xpForLevel(2)).toBe(120);
    expect(xpForLevel(10)).toBe(1400);
  });

  it('xpForLevel is monotonic', () => {
    for (let l = 1; l < MAX_LEVEL; l++) expect(xpForLevel(l)).toBeLessThan(xpForLevel(l + 1));
  });

  it('bountyForXp starts at starting bounty and grows by BOUNTY_PER_XP', () => {
    expect(bountyForXp(0)).toBe(STARTING_BOUNTY);
    expect(bountyForXp(100)).toBe(STARTING_BOUNTY + 100 * 10_000);
  });

  it('maxGearForLevel thresholds', () => {
    expect(maxGearForLevel(1)).toBe(1);
    expect(maxGearForLevel(2)).toBe(2);
    expect(maxGearForLevel(4)).toBe(3);
    expect(maxGearForLevel(6)).toBe(4);
    expect(maxGearForLevel(8)).toBe(5);
  });

  it('gearUnlockLevel matches maxGearForLevel', () => {
    for (const l of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      expect(gearUnlockLevel(maxGearForLevel(l))).toBeLessThanOrEqual(l);
    }
    expect(gearUnlockLevel(1)).toBe(1);
    expect(gearUnlockLevel(5)).toBe(8);
  });

  it('computeXpGain applies combo and bonus multipliers and anti-farm floor', () => {
    const base = computeXpGain({ kind: 'marine_grunt', playerLevel: 1, comboRank: 'C', perfectDodge: false, reflected: false, sneak: false });
    expect(base.base).toBe(10);
    expect(base.comboMult).toBe(1.0);
    expect(base.final).toBe(10);

    const perfect = computeXpGain({ kind: 'marine_grunt', playerLevel: 1, comboRank: 'C', perfectDodge: true, reflected: false, sneak: false });
    expect(perfect.final).toBe(Math.round(10 * 1.25));

    const highLevel = computeXpGain({ kind: 'marine_grunt', playerLevel: 20, comboRank: 'C', perfectDodge: false, reflected: false, sneak: false });
    expect(highLevel.antiFarm).toBe(0.4);
    expect(highLevel.final).toBe(4);
  });

  it('migrateProgress handles legacy totalKos', () => {
    const m = migrateProgress({ totalKos: 5 });
    expect(m.xpTotal).toBe(50);
    expect(m.level).toBeGreaterThanOrEqual(1);
  });

  it('migrateProgress handles empty/invalid input', () => {
    expect(migrateProgress(null)).toEqual({ xpTotal: 0, xpIntoLevel: 0, level: 1, bossGear5Awakened: false });
    expect(migrateProgress(undefined)).toEqual({ xpTotal: 0, xpIntoLevel: 0, level: 1, bossGear5Awakened: false });
  });

  it('migrateProgress computes level from xpTotal', () => {
    const m = migrateProgress({ xpTotal: xpForLevel(5) + 100 });
    expect(m.level).toBe(4);
  });
});
