import type { DockDef, EnemyKind, GearLevel, LevelData } from '../core/types';
import type { Enemy } from '../entities/Enemy';

export const BOSS_KINDS: readonly EnemyKind[] = [
  'captain_brute',
  'marine_captain',
  'fishman_captain',
  'marine_vice_admiral',
  'storm_captain',
  'tidal_emperor',
];

export function isBossKind(kind: EnemyKind): boolean {
  return BOSS_KINDS.includes(kind);
}

export interface PointXZ {
  x: number;
  z: number;
}

export interface ActiveBossLike {
  readonly alive: boolean;
  readonly displayName: string;
  readonly position: PointXZ;
}

export interface Objective {
  x: number;
  z: number;
  label: string;
}

export type BossGateResult = 'inactive' | 'outside' | 'hint' | 'wake';

export function getMaxUnlockedGear(powerLevel: number, bossGear5Awakened: boolean): GearLevel {
  if (bossGear5Awakened) return 5;
  // Gear 2 at LV 2, Gear 3 at LV 4, Gear 4 at LV 6, Gear 5 at LV 8.
  if (powerLevel >= 8) return 5;
  if (powerLevel >= 6) return 4;
  if (powerLevel >= 4) return 3;
  if (powerLevel >= 2) return 2;
  return 1;
}

export function getDockDef(level: LevelData): DockDef {
  if (level.dock) return level.dock;
  return {
    position: { x: level.playerSpawn.x, y: level.playerSpawn.y, z: 44 },
    shipStop: { x: 0, y: 0, z: 50.5 },
    shipHeading: 0,
  };
}

export function isCampCleared(enemies: readonly Enemy[], campId: string): boolean {
  return !enemies.some((e) => e.campId === campId && e.alive);
}

export function countClearedCamps(enemies: readonly Enemy[], level: LevelData): number {
  let count = 0;
  for (const camp of level.camps ?? []) {
    if (isCampCleared(enemies, camp.id)) count++;
  }
  return count;
}

export function getCampMapState(
  enemies: readonly Enemy[],
  campId: string,
): 'idle' | 'alerted' | 'cleared' {
  if (isCampCleared(enemies, campId)) return 'cleared';
  for (const e of enemies) {
    if (e.campId === campId && e.alive && e.state !== 'IDLE' && e.state !== 'DEFEATED') {
      return 'alerted';
    }
  }
  return 'idle';
}

export function countAliveEnemies(enemies: readonly Enemy[]): number {
  let count = 0;
  for (const e of enemies) {
    if (e.alive) count++;
  }
  return count;
}

export function findNearestAliveEnemy(
  enemies: readonly Enemy[],
  playerPosition: Enemy['position'],
): Enemy | null {
  let closest: Enemy | null = null;
  let bestDistSq = Infinity;
  for (const e of enemies) {
    if (!e.alive || e.dormant) continue;
    const d = e.position.distanceToSquared(playerPosition);
    if (d < bestDistSq) {
      bestDistSq = d;
      closest = e;
    }
  }
  return closest;
}

export function computeObjective(opts: {
  enemies: readonly Enemy[];
  level: LevelData;
  playerPosition: PointXZ;
  boss: ActiveBossLike | null;
  bossFightStarted: boolean;
}): Objective | null {
  const { enemies, level, playerPosition, boss, bossFightStarted } = opts;
  let best: Objective | null = null;
  let bestDist = Infinity;
  for (const camp of level.camps ?? []) {
    if (isCampCleared(enemies, camp.id)) continue;
    const d = Math.hypot(camp.center.x - playerPosition.x, camp.center.z - playerPosition.z);
    if (d < bestDist) {
      bestDist = d;
      best = { x: camp.center.x, z: camp.center.z, label: 'Clear the nearest camp' };
    }
  }
  // DECISION: the boss is the objective only after every camp is cleared.
  const allCampsCleared = countClearedCamps(enemies, level) >= (level.camps?.length ?? 0);
  if (allCampsCleared && boss && boss.alive) {
    const targetPos = bossFightStarted ? boss.position : level.bossArena?.center;
    if (targetPos) {
      const d = Math.hypot(targetPos.x - playerPosition.x, targetPos.z - playerPosition.z);
      if (d < bestDist) {
        bestDist = d;
        best = {
          x: targetPos.x,
          z: targetPos.z,
          label: bossFightStarted ? `Defeat ${boss.displayName}` : 'Enter the boss arena',
        };
      }
    }
  }
  return best;
}

/**
 * DECISION: bosses stay dormant until ALL camps are cleared AND the player enters bossArena.triggerRadius; then the gate locks.
 * Returns the gate event for this step so Game can apply side effects.
 */
export function evaluateBossGate(opts: {
  arena: LevelData['bossArena'] | undefined;
  bossAlive: boolean;
  bossFightStarted: boolean;
  playerPosition: PointXZ;
  campsCleared: number;
  campsTotal: number;
}): BossGateResult {
  const { arena, bossAlive, bossFightStarted, playerPosition, campsCleared, campsTotal } = opts;
  if (!arena || !bossAlive || bossFightStarted) return 'inactive';
  const distance = Math.hypot(playerPosition.x - arena.center.x, playerPosition.z - arena.center.z);
  if (distance > arena.triggerRadius) return 'outside';
  return campsCleared < campsTotal ? 'hint' : 'wake';
}
