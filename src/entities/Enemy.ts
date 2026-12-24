import * as THREE from 'three';
import { EnemyStateMachine, type StateMachineConfig } from '../ai/EnemyStateMachine';
import type { DamageElement, EnemyKind, EnemyState, ObstacleDef } from '../core/types';
import { clampToArena, isOnPlatform, resolveEntityObstacles } from '../systems/Collision';

export interface HitResult {
  applied: boolean;
  blocked: boolean;
  shieldBroken: boolean;
  killed: boolean;
  /** Actual HP deducted (includes subclass multipliers such as CaptainBrute's 1.55×). */
  damageDealt: number;
  /** True when the hit landed on an IDLE enemy (sneak attack). */
  sneak?: boolean;
}

const VISION_HALF_ANGLE_COS = Math.cos((70 * Math.PI) / 180); // ~140 degree cone

/**
 * Willpower for Conqueror's Burst (`E`, threshold 30):
 * Marine Grunt 12 (KO), Clown Pirate 18 (stunned), Cannon Crew 22 (stunned),
 * Fishman Brawler 26 (stunned), Shield Guard 30 (stunned), Blade Assassin 60 (unaffected),
 * Seastone Hunter 80 (unaffected), all bosses Infinity (unaffected).
 */

export abstract class Enemy {
  public readonly id: string;
  public readonly kind: EnemyKind;
  public readonly displayName: string;
  public readonly root = new THREE.Group();
  public readonly visual = new THREE.Group();
  public readonly position = new THREE.Vector3();
  public readonly velocity = new THREE.Vector3();
  public readonly radius: number;
  public readonly height: number;

  public hp: number;
  public maxHp: number;
  public alive = true;
  public lastHitByAttackId = -1;
  /** Extra scale for the damage this enemy deals to the player. */
  public damageMult = 1;
  /** Camp membership; bosses have no camp. */
  public campId?: string;
  /** Bosses stay dormant until the player enters the boss arena. */
  public dormant = false;
  public isBoss = false;
  /** Willpower for Conqueror's Burst. Bosses use Infinity. */
  public willpower = 20;
  /** Element/type of the next melee hit. */
  public attackElement: DamageElement = 'blunt';
  /** 0..1+ impact strength for stagger/flinch animation. */
  public hitStrength = 1;
  public stunTimer = 0;
  public roarTimer = 0;
  public phaseBurst = 0;
  /** Gear 5 launch stretch visual timer. */
  public stretchTimer = 0;

  public readonly sm: EnemyStateMachine;
  protected readonly initialSmConfig: StateMachineConfig;
  protected facingYaw = 0;
  protected hitFlash = 0;
  protected defeatTimer = 0;
  protected readonly spawnPos: THREE.Vector3;
  private leashOutTimer = 0;
  private idleTime = 0;
  private _returnHomeCooldown = 0;
  private alertFx!: THREE.Group;

  protected readonly telegraphRing: THREE.Mesh;
  protected readonly lockRing: THREE.Mesh;
  protected bodyMat!: THREE.MeshStandardMaterial;

  constructor(
    scene: THREE.Scene,
    id: string,
    kind: EnemyKind,
    displayName: string,
    spawn: { x: number; y: number; z: number },
    maxHp: number,
    radius: number,
    height: number,
    smConfig: StateMachineConfig,
  ) {
    this.id = id;
    this.kind = kind;
    this.displayName = displayName;
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.radius = radius;
    this.height = height;
    this.spawnPos = new THREE.Vector3(spawn.x, spawn.y, spawn.z);
    this.position.copy(this.spawnPos);
    this.root.position.copy(this.position);
    this.root.add(this.visual);
    this.sm = new EnemyStateMachine(smConfig);
    this.initialSmConfig = { ...smConfig };

    // Telegraph ring on ground during WINDUP
    this.telegraphRing = new THREE.Mesh(
      new THREE.RingGeometry(radius + 0.25, radius + 0.85, 24),
      new THREE.MeshBasicMaterial({
        color: '#ff4d4f',
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      }),
    );
    this.telegraphRing.rotation.x = -Math.PI / 2;
    this.telegraphRing.position.y = 0.05;
    this.telegraphRing.visible = false;
    this.root.add(this.telegraphRing);

    // Lock-on ring on ground
    this.lockRing = new THREE.Mesh(
      new THREE.RingGeometry(radius + 0.22, radius + 0.45, 24),
      new THREE.MeshBasicMaterial({
        color: '#facc15',
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
      }),
    );
    this.lockRing.rotation.x = -Math.PI / 2;
    this.lockRing.position.y = 0.04;
    this.lockRing.visible = false;
    this.root.add(this.lockRing);

    // "!" alert marker, hidden until ALERTED
    this.alertFx = new THREE.Group();
    const alertMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.18, radius * 0.72, radius * 0.18), alertMat);
    bar.position.y = radius * 0.55;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.13, 8, 8), alertMat);
    dot.position.y = -radius * 0.05;
    this.alertFx.add(bar, dot);
    this.alertFx.position.y = height + 0.9;
    this.alertFx.visible = false;
    this.root.add(this.alertFx);

    scene.add(this.root);
  }

  public get state(): EnemyState {
    return this.sm.state;
  }

  public get homePosition(): THREE.Vector3 {
    return this.spawnPos;
  }

  public get deathFinished(): boolean {
    return !this.alive && this.defeatTimer > 1.7;
  }

  public setLocked(locked: boolean): void {
    this.lockRing.visible = locked && this.alive;
  }

  /** Scale windup/recovery tempo and keep the value across respawns (Hard mode). */
  public applyTempoScale(mult: number): void {
    this.sm.config.windupDuration *= mult;
    this.sm.config.recoverDuration *= mult;
    this.initialSmConfig.windupDuration *= mult;
    this.initialSmConfig.recoverDuration *= mult;
  }

  /** Wake a dormant boss when the player enters its arena. */
  public wake(): void {
    if (!this.dormant) return;
    this.dormant = false;
    this.triggerRoar(0.8);
    this.sm.forceState('ALERTED');
    this.sm.stateTimer = 0;
  }

  /** Force this enemy into the alert beat (used by group alert / boss wake). */
  public alert(_playerPos?: THREE.Vector3): void {
    if (!this.alive || this.dormant) return;
    if (this.sm.state !== 'IDLE') return;
    if (this._returnHomeCooldown > 0) return;
    this.sm.forceState('ALERTED');
  }

  public triggerRoar(duration = 0.8): void {
    this.roarTimer = Math.max(this.roarTimer, duration);
  }

  public triggerPhaseBurst(): void {
    this.phaseBurst = 0.5;
  }

  /** Gear 5 rubber sling: stretch the enemy while it is launched away. */
  public launchStretch(duration = 0.7): void {
    this.stretchTimer = Math.max(this.stretchTimer, duration);
  }

  /** Conqueror's Burst: 0 damage, weak-willed enemies are stunned or knocked out. */
  public applyConqueror(threshold: number): 'unaffected' | 'stunned' | 'ko' {
    if (!this.alive || this.isBoss || !Number.isFinite(this.willpower)) return 'unaffected';
    if (this.willpower > threshold) return 'unaffected';
    if (this.willpower < threshold * 0.5) {
      // Weak-willed: knocked out by fear, no damage dealt.
      this.alive = false;
      this.sm.forceState('DEFEATED');
      this.defeatTimer = 0;
      this.velocity.set(0, 6.5, 0);
      this.telegraphRing.visible = false;
      this.lockRing.visible = false;
      this.alertFx.visible = false;
      return 'ko';
    }
    this.sm.forceState('STAGGER');
    this.stunTimer = 2.6;
    return 'stunned';
  }

  public receiveHit(
    amount: number,
    knockDir: THREE.Vector3,
    knockback: number,
    _attackerPos: THREE.Vector3,
    _breaksShield: boolean,
  ): HitResult {
    if (!this.alive || this.dormant) {
      return { applied: false, blocked: false, shieldBroken: false, killed: false, damageDealt: 0, sneak: false };
    }

    // DECISION: sneak attack = +50% damage while IDLE; hitting RETURN pulls enemy back to ALERTED.
    const wasIdle = this.sm.state === 'IDLE';
    const finalAmount = wasIdle ? Math.round(amount * 1.5) : amount;

    // DECISION: no haki, particles, or feedback on non-positive/non-finite damage (armor reduced to 0, NaN, etc.).
    if (!Number.isFinite(finalAmount) || finalAmount <= 0) {
      return { applied: false, blocked: false, shieldBroken: false, killed: false, damageDealt: 0, sneak: false };
    }

    this.hp = Math.max(0, this.hp - finalAmount);
    this.hitFlash = 0.16;
    this.hitStrength = Math.min(1.8, 0.55 + finalAmount / 70);
    this.velocity.x += knockDir.x * knockback;
    this.velocity.z += knockDir.z * knockback;
    this.velocity.y = Math.max(this.velocity.y, knockback > 15 ? 6.2 : 3.6);

    if (this.hp <= 0) {
      this.alive = false;
      this.sm.forceState('DEFEATED');
      this.defeatTimer = 0;
      this.velocity.y = Math.max(this.velocity.y, 7.5);
      this.telegraphRing.visible = false;
      this.lockRing.visible = false;
      this.alertFx.visible = false;
      return { applied: true, blocked: false, shieldBroken: false, killed: true, damageDealt: finalAmount, sneak: wasIdle };
    }

    if (this.sm.state === 'IDLE' || this.sm.state === 'RETURN') {
      this.sm.forceState('ALERTED');
      this.sm.stateTimer = 0;
    }
    this.leashOutTimer = 0;
    return { applied: true, blocked: false, shieldBroken: false, killed: false, damageDealt: finalAmount, sneak: wasIdle };
  }

  public respawn(at?: { x: number; y: number; z: number }): void {
    if (at) {
      this.position.set(at.x, at.y, at.z);
    } else {
      this.position.copy(this.spawnPos);
    }
    this.velocity.set(0, 0, 0);
    this.hp = this.maxHp;
    this.alive = true;
    this.hitFlash = 0;
    this.defeatTimer = 0;
    this.lastHitByAttackId = -1;
    this.stunTimer = 0;
    this.roarTimer = 0;
    this.phaseBurst = 0;
    this.stretchTimer = 0;
    this.leashOutTimer = 0;
    this.dormant = this.isBoss;
    Object.assign(this.sm.config, this.initialSmConfig);
    this.visual.rotation.set(0, this.facingYaw, 0);
    this.visual.scale.setScalar(1);
    this.root.visible = true;
    this.root.position.copy(this.position);
    this.sm.forceState('IDLE');
    this.onRespawn();
  }

  protected onRespawn(): void {
    // Subclasses can restore shields, props, etc.
  }

  public shouldHitPlayer(_playerPos: THREE.Vector3): boolean {
    return false;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    obstacles: ObstacleDef[],
    arenaRadius: number,
    floorY: number,
    skipVisuals = false,
    requirePlatforms = false,
  ): void {
    if (!this.alive) {
      this.defeatTimer += dt;
      // One Piece-style launch, spin, and shrink-out.
      this.visual.rotation.x += dt * 9.5;
      this.visual.rotation.z += dt * 6.5;
      if (this.defeatTimer > 0.7) {
        const s = Math.max(0.01, 1 - (this.defeatTimer - 0.7) * 2.1);
        this.visual.scale.setScalar(s);
        if (s <= 0.02) this.root.visible = false;
      }
      this.velocity.y -= 24 * dt;
      this.position.addScaledVector(this.velocity, dt);
      const groundY = resolveEntityObstacles(this.position, this.radius, obstacles, floorY);
      clampToArena(this.position, this.radius, arenaRadius);
      if (this.position.y <= groundY) {
        this.position.y = groundY;
        this.velocity.y = Math.max(0, this.velocity.y * -0.35);
        this.velocity.x *= 0.82;
        this.velocity.z *= 0.82;
      }
      if (!skipVisuals) this.root.position.copy(this.position);
      return;
    }

    if (!skipVisuals) this.idleTime += dt;
    if (this._returnHomeCooldown > 0) this._returnHomeCooldown = Math.max(0, this._returnHomeCooldown - dt);
    if (this.stunTimer > 0) {
      this.stunTimer = Math.max(0, this.stunTimer - dt);
      // DECISION: Conqueror's Burst stun (2.6 s) holds STAGGER while active; regular shield-break
      // staggers have stunTimer = 0 and still honor their shorter staggerDuration.
      if (this.sm.state === 'STAGGER') this.sm.stateTimer = 0;
    }

    const toPlayerX = playerPos.x - this.position.x;
    const toPlayerZ = playerPos.z - this.position.z;
    const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);

    if (this.dormant) {
      // Dormant bosses stand still and ignore the player until their arena is entered.
      this.velocity.x *= 0.8;
      this.velocity.z *= 0.8;
    } else {
      const notice = this.sm.config.detectRange;
      const halfNotice = notice * 0.5;
      let canSense = false;
      if (distToPlayer <= halfNotice) {
        canSense = true; // hearing
      } else if (distToPlayer <= notice && distToPlayer > 0.001) {
        const fx = Math.sin(this.facingYaw);
        const fz = Math.cos(this.facingYaw);
        const dot = (toPlayerX / distToPlayer) * fx + (toPlayerZ / distToPlayer) * fz;
        canSense = dot >= VISION_HALF_ANGLE_COS;
      }

      // DECISION: leash after player >35 u for 6 s or enemy >45 u from home; bosses never leash.
      // Leash rules for regular enemies (bosses stay in the arena)
      if (!this.isBoss) {
        const homeDistNow = Math.hypot(this.position.x - this.spawnPos.x, this.position.z - this.spawnPos.z);
        if (this.sm.state === 'CHASE' || this.sm.state === 'WINDUP' || this.sm.state === 'ATTACK' || this.sm.state === 'RECOVER' || this.sm.state === 'ALERTED' || this.sm.state === 'STAGGER') {
          if (distToPlayer > 35) this.leashOutTimer += dt;
          else this.leashOutTimer = 0;
          if (this.leashOutTimer > 6 || homeDistNow > 45) {
            this.sm.forceState('RETURN');
            this.leashOutTimer = 0;
          }
        } else if (this.sm.state === 'IDLE') {
          this.leashOutTimer = 0;
        }
      }

      if (this.sm.state === 'RETURN') {
        const hx = this.spawnPos.x - this.position.x;
        const hz = this.spawnPos.z - this.position.z;
        const homeDist = Math.hypot(hx, hz);
        if (homeDist > 0.8) {
          this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, (hx / homeDist) * 4.6, Math.min(1, 7 * dt));
          this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, (hz / homeDist) * 4.6, Math.min(1, 7 * dt));
          this.facingYaw = lerpAngle(this.facingYaw, Math.atan2(hx, hz), Math.min(1, 9 * dt));
        } else {
          this.sm.forceState('IDLE');
          this._returnHomeCooldown = 2.0;
        }
        // Slowly heal on the walk home.
        this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.06 * dt);
      } else {
        const state = this.sm.update(dt, distToPlayer, this.alive, canSense);
        if (state === 'ALERTED' && distToPlayer > 0.001) {
          this.facingYaw = lerpAngle(
            this.facingYaw,
            Math.atan2(toPlayerX, toPlayerZ),
            Math.min(1, 12 * dt),
          );
        }
        if (state === 'IDLE') {
          this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.025 * dt);
        }
        this.stepBehavior(dt, state, toPlayerX, toPlayerZ, distToPlayer);
      }
    }

    const prevX = this.position.x;
    const prevZ = this.position.z;
    this.velocity.y -= 28 * dt;
    this.position.addScaledVector(this.velocity, dt);

    // DECISION: on cove islands (water hazard) enemies stay on walkable platform
    // walkways. They slide/steer along platform edges and never walk down into the water.
    if (requirePlatforms && !isOnPlatform(this.position.x, this.position.z, obstacles)) {
      this.steerOnPlatforms(dt, prevX, prevZ, playerPos, obstacles);
    }

    const groundY = resolveEntityObstacles(this.position, this.radius, obstacles, floorY);
    clampToArena(this.position, this.radius, arenaRadius);
    if (this.position.y <= groundY) {
      this.position.y = groundY;
      this.velocity.y = 0;
    }

    // Safety net: if an enemy somehow ends up in the water, return it to its home platform.
    if (
      requirePlatforms &&
      this.position.y <= floorY + 0.4 &&
      !isOnPlatform(this.position.x, this.position.z, obstacles)
    ) {
      this.position.copy(this.spawnPos);
      this.velocity.set(0, 0, 0);
    }

    if (!skipVisuals) {
      this.root.position.copy(this.position);
      this.visual.rotation.y = this.facingYaw;

      // Alert pop "!" bounce
      if (this.sm.state === 'ALERTED') {
        this.alertFx.visible = true;
        const t = this.sm.stateTimer;
        const pop = t < 0.18 ? t / 0.18 : 1;
        this.alertFx.scale.setScalar((0.5 + pop * 0.9) * (1 + Math.sin(t * 22) * 0.08));
        this.alertFx.position.y = this.height + 0.85 + Math.abs(Math.sin(t * 14)) * 0.25;
      } else {
        this.alertFx.visible = false;
      }

      // Idle breathing sway
      if (this.sm.state === 'IDLE' && this.dormant === false) {
        this.visual.position.y = Math.sin(this.idleTime * 2.1) * 0.035;
      } else if (this.dormant) {
        this.visual.position.y = Math.sin(this.idleTime * 1.4) * 0.05;
      } else {
        this.visual.position.y *= 0.85;
      }

      this.stepVisuals(dt, this.dormant ? 'IDLE' : this.sm.state);

      // Hit reaction shake scaled by impact strength
      if (this.hitFlash > 0) {
        this.visual.position.x = Math.sin(this.hitFlash * 95) * 0.05 * this.hitStrength;
      } else {
        this.visual.position.x = 0;
      }

      // Boss roar / phase burst scale pulse
      if (this.roarTimer > 0) this.roarTimer = Math.max(0, this.roarTimer - dt);
      if (this.phaseBurst > 0) this.phaseBurst = Math.max(0, this.phaseBurst - dt);
      const pulse =
        (this.roarTimer > 0 ? Math.sin(this.roarTimer * 16) * 0.05 : 0) +
        (this.phaseBurst > 0 ? Math.sin(this.phaseBurst * 20) * 0.07 : 0);
      if (this.stretchTimer > 0) {
        this.stretchTimer = Math.max(0, this.stretchTimer - dt);
        const k = Math.sin((this.stretchTimer / 0.7) * Math.PI);
        this.visual.scale.set(1 + k * 0.4, 1 + k * 0.85, 1 - k * 0.3);
        if (this.stretchTimer === 0) this.visual.scale.setScalar(1);
      } else if (Math.abs(pulse) > 0.001) {
        this.visual.scale.setScalar(1 + pulse);
      }

      if (this.lockRing.visible) {
        const pulseScale = 1 + Math.sin(this.idleTime * 8) * 0.08;
        this.lockRing.scale.setScalar(pulseScale);
      }
    }
  }

  /**
   * Platform-constrained move: try the desired step rotated by several angles and
   * pick the valid on-platform candidate that gets closest to the player.
   * Falls back to staying in place when no direction is walkable.
   */
  private steerOnPlatforms(
    dt: number,
    prevX: number,
    prevZ: number,
    playerPos: THREE.Vector3,
    obstacles: ObstacleDef[],
  ): void {
    const stepX = this.velocity.x * dt;
    const stepZ = this.velocity.z * dt;
    const stepLen = Math.hypot(stepX, stepZ);
    let bestX = prevX;
    let bestZ = prevZ;
    let bestDist = Infinity;
    if (stepLen > 0.0001) {
      const baseAngle = Math.atan2(stepZ, stepX);
      const offsets = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.8, -1.8, 2.3, -2.3, 2.8, -2.8];
      for (const off of offsets) {
        const a = baseAngle + off;
        const nx = prevX + Math.cos(a) * stepLen;
        const nz = prevZ + Math.sin(a) * stepLen;
        if (!isOnPlatform(nx, nz, obstacles)) continue;
        const targetX = this.sm.state === 'RETURN' ? this.homePosition.x : playerPos.x;
        const targetZ = this.sm.state === 'RETURN' ? this.homePosition.z : playerPos.z;
        const d = Math.hypot(targetX - nx, targetZ - nz);
        if (d < bestDist) {
          bestDist = d;
          bestX = nx;
          bestZ = nz;
        }
      }
    }
    const moved = bestX !== prevX || bestZ !== prevZ;
    this.position.x = bestX;
    this.position.z = bestZ;
    if (!moved) {
      this.velocity.x = 0;
      this.velocity.z = 0;
    }
  }

  protected abstract stepBehavior(
    dt: number,
    state: EnemyState,
    toPlayerX: number,
    toPlayerZ: number,
    distToPlayer: number,
  ): void;

  protected abstract stepVisuals(dt: number, state: EnemyState): void;
}

export function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}
