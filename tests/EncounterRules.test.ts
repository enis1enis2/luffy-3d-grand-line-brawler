import { describe, it, expect } from 'vitest';
import { computeXpGain } from '../src/systems/Progression';
import {
  getMaxUnlockedGear,
  isCampCleared,
  countClearedCamps,
  countAliveEnemies,
  findNearestAliveEnemy,
  computeObjective,
  evaluateBossGate,
  isBossKind,
} from '../src/systems/EncounterRules';

function fakeEnemy(over: Partial<any> = {}) {
  return {
    id: over.id ?? 'e1',
    campId: over.campId ?? 'camp1',
    alive: over.alive ?? true,
    dormant: over.dormant ?? false,
    state: over.state ?? 'IDLE',
    position: { distanceToSquared: () => 1, distanceTo: () => 1, x: 0, y: 0, z: 0 },
    ...over,
  };
}

function fakeLevel(camps: any[], bossArena?: any) {
  return { camps, bossArena };
}

describe('EncounterRules', () => {
  it('getMaxUnlockedGear respects bossGear5Awakened', () => {
    expect(getMaxUnlockedGear(1, false)).toBe(1);
    expect(getMaxUnlockedGear(8, false)).toBe(5);
    expect(getMaxUnlockedGear(1, true)).toBe(5);
  });

  it('isCampCleared true when no alive enemies in camp', () => {
    expect(isCampCleared([fakeEnemy({ alive: false })], 'camp1')).toBe(true);
    expect(isCampCleared([fakeEnemy({ alive: true })], 'camp1')).toBe(false);
  });

  it('countClearedCamps counts cleared camps', () => {
    const enemies = [fakeEnemy({ campId: 'camp1', alive: false }), fakeEnemy({ campId: 'camp2', alive: true })];
    expect(countClearedCamps(enemies, fakeLevel([{ id: 'camp1' }, { id: 'camp2' }]))).toBe(1);
  });

  it('countAliveEnemies counts alive', () => {
    expect(countAliveEnemies([fakeEnemy({ alive: true }), fakeEnemy({ alive: false })])).toBe(1);
  });

  it('findNearestAliveEnemy skips dormant and dead', () => {
    const e1 = { ...fakeEnemy({ id: 'far' }), position: { distanceToSquared: () => 100, x: 0, y: 0, z: 0 } };
    const e2 = { ...fakeEnemy({ id: 'near' }), position: { distanceToSquared: () => 1, x: 0, y: 0, z: 0 } };
    expect(findNearestAliveEnemy([e1, e2], { x: 0, y: 0, z: 0 })!.id).toBe('near');
    expect(findNearestAliveEnemy([{ ...e2, dormant: true }], { x: 0, y: 0, z: 0 })).toBeNull();
  });

  it('computeObjective picks nearest camp, then boss after all cleared', () => {
    const level = fakeLevel([{ id: 'c1', center: { x: 0, z: 0 } }, { id: 'c2', center: { x: 50, z: 0 } }]);
    const obj = computeObjective({ enemies: [fakeEnemy({ campId: 'c1', alive: true })], level, playerPosition: { x: 0, z: 0 }, boss: null, bossFightStarted: false });
    expect(obj).not.toBeNull();
    expect(obj!.label).toBe('Clear the nearest camp');
  });

  it('computeObjective targets boss when all camps cleared', () => {
    const level = fakeLevel([{ id: 'c1', center: { x: 0, z: 0 } }]);
    const boss = { alive: true, displayName: 'Boss', position: { x: 100, z: 100 } };
    const obj = computeObjective({ enemies: [fakeEnemy({ campId: 'c1', alive: false })], level, playerPosition: { x: 0, z: 0 }, boss, bossFightStarted: true });
    expect(obj!.label).toContain('Defeat Boss');
  });

  it('evaluateBossGate states', () => {
    const arena = { center: { x: 0, z: 0 }, triggerRadius: 10 };
    expect(evaluateBossGate({ arena, bossAlive: true, bossFightStarted: false, playerPosition: { x: 100, z: 0 }, campsCleared: 0, campsTotal: 1 })).toBe('outside');
    expect(evaluateBossGate({ arena, bossAlive: true, bossFightStarted: false, playerPosition: { x: 0, z: 0 }, campsCleared: 0, campsTotal: 1 })).toBe('hint');
    expect(evaluateBossGate({ arena, bossAlive: true, bossFightStarted: false, playerPosition: { x: 0, z: 0 }, campsCleared: 1, campsTotal: 1 })).toBe('wake');
    expect(evaluateBossGate({ arena, bossAlive: false, bossFightStarted: false, playerPosition: { x: 0, z: 0 }, campsCleared: 0, campsTotal: 1 })).toBe('inactive');
  });

  it('isBossKind recognizes boss kinds', () => {
    expect(isBossKind('tidal_emperor')).toBe(true);
    expect(isBossKind('marine_grunt')).toBe(false);
  });
});
