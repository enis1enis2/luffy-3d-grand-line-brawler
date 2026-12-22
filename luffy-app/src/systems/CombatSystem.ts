import * as THREE from 'three';
import type { CameraRig } from '../core/CameraRig';
import type { AttackKind, DamageElement } from '../core/types';
import type { Enemy } from '../entities/Enemy';
import type { Player } from '../entities/Player';
import type { Projectile } from '../entities/Projectile';
import type { TidalEmperor } from '../entities/TidalEmperor';
import { pointToSegmentDistanceSq } from './Collision';
import type { ParticleSystem } from './ParticleSystem';

export interface CombatEvents {
  onEnemyHit?: (
    enemy: Enemy,
    damage: number,
    killed: boolean,
    heavy: boolean,
    attackKind: AttackKind | 'reflect',
    reduced?: boolean,
    sneak?: boolean,
  ) => void;
  onShieldBlocked?: (enemy: Enemy, needsGear5: boolean) => void;
  onShieldBroken?: (enemy: Enemy) => void;
  onReflected?: (proj: Projectile) => void;
  onPlayerHit?: (damage: number, isSeastone: boolean) => void;
  /** Lightning hit Luffy: 0 damage, rubber immunity popup. */
  onLightningImmune?: (enemy: Enemy) => void;
}

type PlayerDamageType = 'blunt' | 'blade' | 'bullet' | 'seastone' | 'water' | 'wind';

function toPlayerDamageType(el: DamageElement): PlayerDamageType {
  switch (el) {
    case 'seastone':
      return 'seastone';
    case 'blade':
      return 'blade';
    case 'bullet':
      return 'bullet';
    case 'water':
      return 'water';
    case 'wind':
      return 'wind';
    default:
      return 'blunt';
  }
}

export class CombatSystem {
  private hitStopTimer = 0;
  private readonly particles: ParticleSystem;
  private readonly cameraRig: CameraRig;
  private readonly events: CombatEvents;

  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpHitPos = new THREE.Vector3();

  constructor(
    particles: ParticleSystem,
    cameraRig: CameraRig,
    events: CombatEvents = {},
  ) {
    this.particles = particles;
    this.cameraRig = cameraRig;
    this.events = events;
  }

  public tickHitStop(dt: number): boolean {
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      return true;
    }
    return false;
  }

  public resolve(
    player: Player,
    enemies: Enemy[],
    projectiles: Projectile[],
    enemyDamageMult = 1.0,
  ): void {
    const activeHit = player.getActiveAttackHit();

    for (const enemy of enemies) {
      if (!enemy.alive || enemy.dormant) continue;

      // 1) Player attack volume vs enemy capsule
      if (activeHit && enemy.lastHitByAttackId !== activeHit.attackId) {
        const hitRadius = activeHit.radius + enemy.radius;
        const enemyCenterY = enemy.position.y + enemy.height * 0.52;
        const distSq = pointToSegmentDistanceSq(
          enemy.position.x,
          enemyCenterY,
          enemy.position.z,
          activeHit.start.x,
          activeHit.start.y,
          activeHit.start.z,
          activeHit.tip.x,
          activeHit.tip.y,
          activeHit.tip.z,
        );

        if (distSq <= hitRadius * hitRadius) {
          enemy.lastHitByAttackId = activeHit.attackId;

          this.tmpDir
            .set(enemy.position.x - player.position.x, 0, enemy.position.z - player.position.z)
            .normalize();
          if (this.tmpDir.lengthSq() < 0.01) this.tmpDir.set(0, 0, -1);

          // For the Tidal Emperor's Phase 3 shield, only Gear 5 breaks it.
          // DECISION: Gear 5 pistol/gatling punches curve around a Shield Guard's guard (treated as a shield break).
          const curveAroundGuard =
            activeHit.isGear5 &&
            enemy.kind === 'shield_guard' &&
            (activeHit.kind === 'pistol' || activeHit.kind === 'gatling');
          const breaks =
            enemy.kind === 'tidal_emperor' && (enemy as TidalEmperor).gear5ShieldUp
              ? activeHit.isGear5
              : activeHit.breaksShield || curveAroundGuard;

          // Phase 2 Tidal Emperor scales reduce damage from Gear 1 and Gear 2.
          let damage = activeHit.damage;
          let reduced = false;
          if (enemy.kind === 'tidal_emperor') {
            const scaleMult = (enemy as TidalEmperor).getScaleDamageMult(activeHit.gear);
            if (scaleMult < 1) {
              damage = Math.round(damage * scaleMult);
              reduced = true;
            }
          }

          // DECISION: Seastone Hunter takes x0.75 damage unless Armament Hardening is on.
          // Seastone Hunter armor resists normal hits; Armament Hardening bypasses it.
          if (enemy.kind === 'seastone_hunter' && !player.armamentActive) {
            damage = Math.round(damage * 0.75);
            reduced = true;
          }

          const wasIdle = enemy.state === 'IDLE' || enemy.state === 'RETURN';
          const res = enemy.receiveHit(
            damage,
            this.tmpDir,
            activeHit.knockback,
            player.position,
            breaks,
          );
          const sneak = Boolean(res.sneak ?? wasIdle);
          const shownDamage = res.damageDealt;

          this.tmpHitPos.set(enemy.position.x, enemyCenterY, enemy.position.z);

          if (res.blocked) {
            const needsGear5 =
              enemy.kind === 'tidal_emperor' && (enemy as TidalEmperor).gear5ShieldUp;
            this.particles.spawnBurst(
              this.tmpHitPos,
              8,
              needsGear5 ? '#ef4444' : '#93c5fd',
              5,
              0.7,
            );
            this.hitStopTimer = 0.03;
            this.cameraRig.triggerShake(0.1, 0.08);
            this.events.onShieldBlocked?.(enemy, needsGear5);
          } else if (res.applied) {
            const heavy = activeHit.kind === 'bazooka' || activeHit.isGear5;
            player.gainHaki(
              res.killed ? 22 : heavy ? 20 : activeHit.kind === 'gatling' ? 6 : 13,
            );
            // DECISION: Gear 5 bazooka launch — stretch the enemy and sling it away with extra lift.
            if (activeHit.isGear5 && activeHit.kind === 'bazooka' && !res.killed) {
              enemy.launchStretch();
              enemy.velocity.x += this.tmpDir.x * 8;
              enemy.velocity.z += this.tmpDir.z * 8;
              enemy.velocity.y = Math.max(enemy.velocity.y, 9.0);
            }

            if (res.shieldBroken) {
              this.particles.spawnBurst(this.tmpHitPos, 20, '#f59e0b', 8.5, 1.2);
              this.events.onShieldBroken?.(enemy);
            }

            this.particles.spawnBurst(
              this.tmpHitPos,
              res.killed ? 18 : heavy ? 16 : 8,
              res.killed ? '#ffffff' : activeHit.isGear5 ? '#e9d5ff' : heavy ? '#fb923c' : '#ffe066',
              res.killed ? 7 : heavy ? 8 : 5,
              res.killed ? 1.2 : heavy ? 1.15 : 0.85,
            );

            if (sneak) {
              this.particles.spawnBurst(this.tmpHitPos, 10, '#fde047', 7, 1.0);
            }

            // Giant Smash carries a heavier hit-stop
            const baseHitStop = res.killed
              ? Math.max(0.095, activeHit.hitStop)
              : activeHit.hitStop;
            this.hitStopTimer = Math.max(this.hitStopTimer, baseHitStop);
            this.cameraRig.triggerShake(
              res.killed ? 0.28 : heavy ? (activeHit.gear === 3 ? 0.34 : 0.28) : 0.14,
              res.killed ? 0.18 : heavy ? 0.16 : 0.1,
            );
            this.events.onEnemyHit?.(
              enemy,
              shownDamage,
              res.killed,
              heavy,
              activeHit.kind,
              reduced,
              sneak,
            );
          }
        }
      }

      // 2) Enemy melee attack vs Player
      if (enemy.shouldHitPlayer(player.position)) {
        // DECISION: lightning-typed hits deal 0 damage and pop "Rubber immune!" (rubber body).
        // Lightning immunity: rubber body takes 0 damage and pops "Rubber immune!".
        if (enemy.attackElement === 'lightning') {
          this.tmpHitPos.set(player.position.x, player.position.y + 1.2, player.position.z);
          this.particles.spawnBurst(this.tmpHitPos, 12, '#fde047', 6, 0.95);
          this.events.onLightningImmune?.(enemy);
          continue;
        }

        this.tmpDir
          .set(player.position.x - enemy.position.x, 0, player.position.z - enemy.position.z)
          .normalize();
        if (this.tmpDir.lengthSq() < 0.01) this.tmpDir.set(0, 0, 1);
        const baseDmg =
          enemy.kind === 'marine_captain' || enemy.kind === 'marine_vice_admiral'
            ? 25
            : enemy.kind === 'captain_brute' ||
                enemy.kind === 'fishman_captain' ||
                enemy.kind === 'storm_captain' ||
                enemy.kind === 'tidal_emperor'
              ? 24
              : enemy.kind === 'shield_guard' || enemy.kind === 'seastone_hunter'
                ? 19
                : enemy.kind === 'fishman_brawler'
                  ? 20
                  : enemy.kind === 'blade_assassin'
                    ? 18
                    : 16;
        const dmg = Math.round(baseDmg * enemyDamageMult * enemy.damageMult);
        const type = toPlayerDamageType(enemy.attackElement);
        // Actual HP lost after player resistances (blunt/bullet ×0.75, Gear 4 stance).
        let actualDmg = dmg;
        if (type === 'blunt' || type === 'bullet') actualDmg = Math.round(dmg * 0.75);
        if (player.gear === 4 && player.gear4Timer > 0) {
          if (player.gear4Stance === 'tank') actualDmg = Math.round(actualDmg * 0.5);
          else if (player.gear4Stance === 'bounce') actualDmg = Math.round(actualDmg * 0.85);
          else if (player.gear4Stance === 'snake') actualDmg = Math.round(actualDmg * 0.9);
        }
        const hurt = player.takeDamage(dmg, this.tmpDir, type);
        if (hurt) {
          const isSeastone = enemy.attackElement === 'seastone';
          if (isSeastone) player.applySeastoneHit(4.0);
          this.tmpHitPos.set(player.position.x, player.position.y + 1.2, player.position.z);
          this.particles.spawnBurst(this.tmpHitPos, 9, isSeastone ? '#22d3ee' : '#ff595e', 5, 0.85);
          this.cameraRig.triggerShake(0.24, 0.15);
          this.events.onPlayerHit?.(actualDmg, isSeastone);
        }
      }
    }

    // 3) Projectiles vs Player (with Balloon reflect and Snake weave) + Reflected vs Enemies
    const playerCenterY = player.position.y + player.height * 0.52;
    for (const p of projectiles) {
      if (!p.alive) continue;

      if (p.reflected) {
        for (const enemy of enemies) {
          if (!enemy.alive || enemy.dormant) continue;
          const dist = Math.hypot(
            p.position.x - enemy.position.x,
            p.position.y - (enemy.position.y + enemy.height * 0.52),
            p.position.z - enemy.position.z,
          );
          if (dist <= p.radius + enemy.radius + 0.35) {
            p.alive = false;
            this.tmpDir.set(p.velocity.x, 0, p.velocity.z).normalize();
            let damage = p.kind === 'cannonball' ? 58 : 34;
            let reduced = false;
            if (enemy.kind === 'tidal_emperor') {
              const scaleMult = (enemy as TidalEmperor).getScaleDamageMult(1);
              if (scaleMult < 1) {
                damage = Math.round(damage * scaleMult);
                reduced = true;
              }
            }
            if (enemy.kind === 'seastone_hunter' && !player.armamentActive) {
              damage = Math.round(damage * 0.75);
              reduced = true;
            }
            // Reflected shots are not Gear 5 hits, so they cannot break the Tidal Emperor aura.
            const breaksAura =
              enemy.kind === 'tidal_emperor' && (enemy as TidalEmperor).gear5ShieldUp ? false : true;
            const wasIdle = enemy.state === 'IDLE' || enemy.state === 'RETURN';
            const res = enemy.receiveHit(damage, this.tmpDir, 15, player.position, breaksAura);
            const sneak = Boolean(res.sneak ?? wasIdle);
            const shownDamage = res.damageDealt;

            this.particles.spawnBurst(p.position, 14, '#facc15', 7, 1.05);

            if (res.blocked) {
              const needsGear5 =
                enemy.kind === 'tidal_emperor' && (enemy as TidalEmperor).gear5ShieldUp;
              this.particles.spawnBurst(
                p.position,
                8,
                needsGear5 ? '#ef4444' : '#93c5fd',
                5,
                0.7,
              );
              this.hitStopTimer = 0.03;
              this.cameraRig.triggerShake(0.1, 0.08);
              this.events.onShieldBlocked?.(enemy, needsGear5);
            } else if (res.applied) {
              const heavy = true;
              player.gainHaki(res.killed ? 22 : 20);
              this.cameraRig.triggerShake(0.22, 0.15);
              this.hitStopTimer = Math.max(this.hitStopTimer, 0.05);

              if (res.shieldBroken) {
                this.particles.spawnBurst(p.position, 20, '#f59e0b', 8.5, 1.2);
                this.events.onShieldBroken?.(enemy);
              }

              this.particles.spawnBurst(
                p.position,
                res.killed ? 18 : 16,
                res.killed ? '#ffffff' : '#fb923c',
                res.killed ? 7 : 8,
                res.killed ? 1.2 : 1.15,
              );

              if (sneak) {
                this.particles.spawnBurst(p.position, 10, '#fde047', 7, 1.0);
              }

              this.events.onEnemyHit?.(
                enemy,
                shownDamage,
                res.killed,
                heavy,
                'reflect',
                reduced,
                sneak,
              );
            }
            break;
          }
        }
        continue;
      }

      const dist = Math.hypot(
        p.position.x - player.position.x,
        p.position.y - playerCenterY,
        p.position.z - player.position.z,
      );

      // Gear 4 Snake weaves past projectiles.
      if (player.weavesProjectiles) {
        continue;
      }

      if (player.balloonTimer > 0 && dist <= p.radius + player.radius + 1.0) {
        p.reflect();
        this.particles.spawnBurst(p.position, 12, '#fde047', 6, 0.9);
        this.events.onReflected?.(p);
        continue;
      }

      if (dist <= p.radius + player.radius) {
        p.alive = false;
        this.tmpDir.set(p.velocity.x, 0, p.velocity.z).normalize();
        if (this.tmpDir.lengthSq() < 0.01) this.tmpDir.set(0, 0, 1);
        const dmg = Math.round(p.damage * enemyDamageMult * p.damageMult);
        const type: PlayerDamageType = p.kind === 'knife' ? 'blade' : 'bullet';
        const hurt = player.takeDamage(dmg, this.tmpDir, type);
        if (hurt) {
          this.particles.spawnBurst(p.position, 8, '#ff595e', 5, 0.75);
          this.cameraRig.triggerShake(0.18, 0.12);
          this.events.onPlayerHit?.(dmg, false);
        }
      }
    }
  }
}
