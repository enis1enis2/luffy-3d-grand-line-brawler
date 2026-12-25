import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as THREE from 'three';
import { CombatSystem } from '../src/systems/CombatSystem';
import type { Player } from '../src/entities/Player';
import type { Enemy } from '../src/entities/Enemy';
import type { Projectile } from '../src/entities/Projectile';
import type { HitResult } from '../src/entities/Enemy';

function fakePlayer(hit: {
  damage: number; knockback: number; breaksShield: boolean; isGear5: boolean;
  kind: string; radius: number; gear: number; attackId: number;
} | null = null): Player {
  return {
    position: new THREE.Vector3(0, 0, 0),
    gainHaki: () => {},
    armamentActive: false,
    gear: 1,
    getActiveAttackHit: () => hit
      ? {
          kind: hit.kind as any,
          start: new THREE.Vector3(0, 0, 0),
          tip: new THREE.Vector3(2, 0, 0),
          radius: hit.radius,
          damage: hit.damage,
          knockback: hit.knockback,
          breaksShield: hit.breaksShield,
          isGear5: hit.isGear5,
          gear: hit.gear,
          hitStop: 0.05,
          attackId: hit.attackId,
        }
      : null,
  } as unknown as Player;
}

function makeEnemy(over: {
  hp?: number; kind?: string; alive?: boolean; dormant?: boolean;
  position?: { x: number; y: number; z: number }; radius?: number; height?: number;
  attackElement?: any; damageMult?: number; gear5ShieldUp?: boolean;
  shouldHitPlayer?: boolean;
} = {}) {
  const pos = new THREE.Vector3(over.position?.x ?? 2, over.position?.y ?? 0, over.position?.z ?? 0);
  const received: HitResult[] = [];
  const enemy = {
    id: 'e1',
    kind: over.kind ?? 'marine_grunt',
    alive: over.alive ?? true,
    dormant: over.dormant ?? false,
    position: pos as any,
    radius: over.radius ?? 0.5,
    height: over.height ?? 1.8,
    lastHitByAttackId: -1,
    attackElement: over.attackElement ?? 'blunt',
    damageMult: over.damageMult ?? 1,
    gear5ShieldUp: over.gear5ShieldUp ?? false,
    receiveHit: (amount: number, _knockDir: any, _knockback: number, _attackerPos: any, breaksShield: boolean) => {
      const alive = over.alive ?? true;
      const dormant = over.dormant ?? false;
      if (!alive || dormant) return { applied: false, blocked: false, shieldBroken: false, killed: false, damageDealt: 0, sneak: false } as HitResult;
      // Tidal Emperor phase-3 shield: only Gear 5 breaks it.
      if (over.kind === 'tidal_emperor' && over.gear5ShieldUp && !breaksShield) {
        const res: HitResult = { applied: false, blocked: true, shieldBroken: false, killed: false, damageDealt: 0, sneak: false };
        received.push(res);
        return res;
      }
      const dmg = Math.round(amount);
      const hp = (over.hp ?? 100) - dmg;
      const killed = hp <= 0;
      const res: HitResult = { applied: true, blocked: false, shieldBroken: false, killed, damageDealt: dmg, sneak: false };
      received.push(res);
      return res;
    },
    shouldHitPlayer: () => over.shouldHitPlayer ?? false,
    getScaleDamageMult: () => 1,
    launchStretch: () => {},
    velocity: new THREE.Vector3(),
    _received: received,
  };
  return enemy;
}

function fakeProjectile(): Projectile {
  return { alive: false, radius: 0.3, position: new THREE.Vector3(), velocity: new THREE.Vector3(), damage: 10, damageMult: 1, kind: 'cannonball', reflect: () => {} } as unknown as Projectile;
}

describe('CombatSystem integration', () => {
  let particles: any;
  let cameraRig: any;
  let events: any;

  beforeEach(() => {
    particles = { spawnBurst: () => {} };
    cameraRig = { triggerShake: () => {} };
    events = {
      onEnemyHit: vi.fn(),
      onShieldBlocked: vi.fn(),
      onShieldBroken: vi.fn(),
      onReflected: vi.fn(),
      onPlayerHit: vi.fn(),
      onLightningImmune: vi.fn(),
    };
  });

  it('applies damage and kills an enemy', () => {
    const combat = new CombatSystem(particles, cameraRig, events);
    const player = fakePlayer({ damage: 120, knockback: 10, breaksShield: false, isGear5: false, kind: 'pistol', radius: 0.5, gear: 1, attackId: 1 });
    const enemy = makeEnemy({ hp: 100, kind: 'marine_grunt' });
    combat.resolve(player, [enemy], [], 1);
    expect(enemy._received.length).toBe(1);
    expect(enemy._received[0].killed).toBe(true);
    expect(events.onEnemyHit).toHaveBeenCalled();
  });

  it('does not hit dormant or dead enemies', () => {
    const combat = new CombatSystem(particles, cameraRig, events);
    const player = fakePlayer({ damage: 120, knockback: 10, breaksShield: false, isGear5: false, kind: 'pistol', radius: 0.5, gear: 1, attackId: 1 });
    const dead = makeEnemy({ alive: false, hp: 100 });
    const dormant = makeEnemy({ dormant: true, hp: 100 });
    combat.resolve(player, [dead, dormant], [], 1);
    expect(dead._received.length).toBe(0);
    expect(dormant._received.length).toBe(0);
    expect(events.onEnemyHit).not.toHaveBeenCalled();
  });

  it('reduces damage vs seastone hunter without armament', () => {
    const combat = new CombatSystem(particles, cameraRig, events);
    const player = fakePlayer({ damage: 100, knockback: 10, breaksShield: false, isGear5: false, kind: 'pistol', radius: 0.5, gear: 1, attackId: 1 });
    const enemy = makeEnemy({ kind: 'seastone_hunter', hp: 100 });
    combat.resolve(player, [enemy], [], 1);
    expect(enemy._received[0].damageDealt).toBe(75); // 100 * 0.75
  });

  it('applies full damage vs seastone hunter with armament', () => {
    const combat = new CombatSystem(particles, cameraRig, events);
    const player = fakePlayer({ damage: 100, knockback: 10, breaksShield: false, isGear5: false, kind: 'pistol', radius: 0.5, gear: 1, attackId: 1 });
    (player as any).armamentActive = true;
    const enemy = makeEnemy({ kind: 'seastone_hunter', hp: 100 });
    combat.resolve(player, [enemy], [], 1);
    expect(enemy._received[0].damageDealt).toBe(100);
  });

  it('tidal emperor gear5 shield blocks non-gear5', () => {
    const combat = new CombatSystem(particles, cameraRig, events);
    const player = fakePlayer({ damage: 100, knockback: 10, breaksShield: false, isGear5: false, kind: 'pistol', radius: 0.5, gear: 1, attackId: 1 });
    const enemy = makeEnemy({ kind: 'tidal_emperor', hp: 100, gear5ShieldUp: true });
    combat.resolve(player, [enemy], [], 1);
    expect(enemy._received[0].killed).toBe(false);
    expect(events.onShieldBlocked).toHaveBeenCalled();
  });

  it('tidal emperor gear5 shield is broken by gear5', () => {
    const combat = new CombatSystem(particles, cameraRig, events);
    const player = fakePlayer({ damage: 100, knockback: 10, breaksShield: true, isGear5: true, kind: 'pistol', radius: 1.0, gear: 5, attackId: 1 });
    const enemy = makeEnemy({ kind: 'tidal_emperor', hp: 100, gear5ShieldUp: true });
    combat.resolve(player, [enemy], [], 1);
    expect(enemy._received[0].applied).toBe(true);
  });

  it('player with no active attack hits nothing', () => {
    const combat = new CombatSystem(particles, cameraRig, events);
    const player = fakePlayer(null);
    const enemy = makeEnemy({ hp: 100 });
    combat.resolve(player, [enemy], [], 1);
    expect(enemy._received.length).toBe(0);
    expect(events.onEnemyHit).not.toHaveBeenCalled();
  });

  it('lightning enemy triggers rubber immunity (no player damage)', () => {
    const combat = new CombatSystem(particles, cameraRig, events);
    const player = fakePlayer(null);
    const enemy = makeEnemy({ attackElement: 'lightning', hp: 100, shouldHitPlayer: true });
    combat.resolve(player, [enemy], [], 1);
    expect(events.onLightningImmune).toHaveBeenCalled();
    expect(events.onPlayerHit).not.toHaveBeenCalled();
  });
});
