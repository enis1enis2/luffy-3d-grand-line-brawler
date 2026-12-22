import * as THREE from 'three';
import type { EnemyState, GearLevel } from '../core/types';
import { Enemy, type HitResult } from './Enemy';

/**
 * Island 6 Final Boss: Tidal Emperor
 * Original dragon-ship colossus with a 3-phase fight. In Phase 3, the crimson
 * aura shield requires Gear 5 (key 5) attacks to shatter.
 */
export class TidalEmperor extends Enemy {
  public phase: 1 | 2 | 3 = 1;
  public vulnerable = false;
  public gear5ShieldUp = false;
  private vulnerableTimer = 0;
  private slamRadius = 0;
  private readonly dragonShieldMesh: THREE.Mesh;
  private readonly slamRing: THREE.Mesh;
  private readonly weakPointRing: THREE.Mesh;
  private readonly wingL: THREE.Mesh;
  private readonly wingR: THREE.Mesh;
  private onPhaseChange?: (phase: 1 | 2 | 3) => void;
  private onSlam?: () => void;

  constructor(
    scene: THREE.Scene,
    id: string,
    spawn: { x: number; y: number; z: number },
    callbacks: { onPhaseChange?: (phase: 1 | 2 | 3) => void; onSlam?: () => void } = {},
  ) {
    super(
      scene,
      id,
      'tidal_emperor',
      'TIDAL EMPEROR',
      spawn,
      780,
      1.25,
      4.1,
      {
        detectRange: 16,
        attackRange: 4.4,
        windupDuration: 0.56,
        attackDuration: 0.3,
        recoverDuration: 1.0,
        staggerDuration: 0.28,
      },
    );
    this.onPhaseChange = callbacks.onPhaseChange;
    this.onSlam = callbacks.onSlam;
    this.isBoss = true;
    this.dormant = true;
    this.willpower = Infinity;
    this.attackElement = 'water';

    this.bodyMat = new THREE.MeshStandardMaterial({ color: '#450a0a', roughness: 0.48, metalness: 0.25 });
    const scaleMat = new THREE.MeshStandardMaterial({ color: '#991b1b', roughness: 0.42, metalness: 0.3 });
    const hornMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.35, metalness: 0.55 });
    const fireMat = new THREE.MeshStandardMaterial({
      color: '#fb923c',
      emissive: '#ea580c',
      emissiveIntensity: 0.8,
    });

    // Dragon-ship motif: mast, torn sail, and wave-carved prow
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 4.8, 8), hornMat);
    mast.position.set(0, 4.4, -0.9);
    mast.castShadow = true;
    this.visual.add(mast);
    const sail = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 2.1, 0.1),
      new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.85, side: THREE.DoubleSide }),
    );
    sail.position.set(0, 5.2, -0.9);
    sail.rotation.x = 0.12;
    this.visual.add(sail);
    const prow = new THREE.Mesh(new THREE.ConeGeometry(0.75, 2.0, 6), hornMat);
    prow.rotation.x = Math.PI / 2;
    prow.position.set(0, 2.0, 1.45);
    prow.castShadow = true;
    this.visual.add(prow);

    // Massive dragon-giant body
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(1.05, 1.4, 10, 16), this.bodyMat);
    torso.position.y = 2.15;
    torso.castShadow = true;
    this.visual.add(torso);

    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 10), scaleMat);
    chest.position.set(0, 2.25, 0.45);
    chest.scale.set(1.05, 1.15, 0.65);
    this.visual.add(chest);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 12), scaleMat);
    head.position.y = 3.5;
    head.castShadow = true;
    this.visual.add(head);

    // Dragon horns
    const hornGeo = new THREE.ConeGeometry(0.18, 1.1, 6);
    const hornL = new THREE.Mesh(hornGeo, hornMat);
    hornL.position.set(-0.55, 4.15, -0.05);
    hornL.rotation.z = 0.55;
    const hornR = hornL.clone();
    hornR.position.x = 0.55;
    hornR.rotation.z = -0.55;
    this.visual.add(hornL, hornR);

    // Glowing eyes
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), fireMat);
    eyeL.position.set(-0.22, 3.58, 0.52);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.22;
    this.visual.add(eyeL, eyeR);

    // Stylized dragon wings
    const wingGeo = new THREE.BoxGeometry(2.3, 1.5, 0.16);
    this.wingL = new THREE.Mesh(wingGeo, scaleMat);
    this.wingL.position.set(-1.75, 2.65, -0.5);
    this.wingL.rotation.y = 0.25;
    this.wingR = new THREE.Mesh(wingGeo, scaleMat);
    this.wingR.position.set(1.75, 2.65, -0.5);
    this.wingR.rotation.y = -0.25;
    this.visual.add(this.wingL, this.wingR);

    // Phase 3 Gear-5-only dragon aura shield
    this.dragonShieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(2.15, 20, 16),
      new THREE.MeshBasicMaterial({
        color: '#ef4444',
        transparent: true,
        opacity: 0.26,
        wireframe: true,
      }),
    );
    this.dragonShieldMesh.position.y = 2.2;
    this.dragonShieldMesh.visible = false;
    this.visual.add(this.dragonShieldMesh);

    this.slamRing = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.55, 32),
      new THREE.MeshBasicMaterial({
        color: '#fb923c',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      }),
    );
    this.slamRing.rotation.x = -Math.PI / 2;
    this.slamRing.position.y = 0.08;
    this.slamRing.visible = false;
    this.root.add(this.slamRing);

    this.weakPointRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.75, 0.09, 8, 20),
      new THREE.MeshBasicMaterial({ color: '#fde047' }),
    );
    this.weakPointRing.rotation.x = Math.PI / 2;
    this.weakPointRing.position.y = 4.65;
    this.weakPointRing.visible = false;
    this.visual.add(this.weakPointRing);
  }

  protected override onRespawn(): void {
    this.phase = 1;
    this.vulnerable = false;
    this.gear5ShieldUp = false;
    this.dragonShieldMesh.visible = false;
    this.vulnerableTimer = 0;
    this.slamRadius = 0;
    this.slamRing.visible = false;
    this.attackElement = 'water';
    this.bodyMat.emissive.set('#000000');
    this.bodyMat.emissiveIntensity = 0;
  }

  /** Phase 2 scales blunt low Gears. Gear 3 and up break through at full damage. */
  public getScaleDamageMult(gear: GearLevel): number {
    if (this.phase !== 2) return 1;
    if (gear <= 1) return 0.55;
    if (gear === 2) return 0.8;
    return 1;
  }

  public override receiveHit(
    amount: number,
    knockDir: THREE.Vector3,
    knockback: number,
    attackerPos: THREE.Vector3,
    breaksShield: boolean,
  ): HitResult {
    // Gear 5 aura shield blocks non-Gear-5 attacks in Phase 3 (passes through via CombatSystem checking isGear5)
    if (this.gear5ShieldUp && !breaksShield) {
      this.hitFlash = 0.08;
      return { applied: false, blocked: true, shieldBroken: false, killed: false, damageDealt: 0 };
    }
    let broke = false;
    if (this.gear5ShieldUp && breaksShield) {
      this.gear5ShieldUp = false;
      this.dragonShieldMesh.visible = false;
      this.vulnerable = true;
      this.vulnerableTimer = 2.4;
      broke = true;
    }

    const mult = this.vulnerable ? 1.55 : 1.0;
    const res = super.receiveHit(Math.round(amount * mult), knockDir, knockback * 0.28, attackerPos, breaksShield);

    if (res.applied && !res.killed) {
      const ratio = this.hp / this.maxHp;
      const nextPhase: 1 | 2 | 3 = ratio <= 0.35 ? 3 : ratio <= 0.68 ? 2 : 1;
      if (nextPhase !== this.phase) {
        this.phase = nextPhase;
        this.sm.config.recoverDuration = nextPhase === 3 ? 0.85 : 1.02;
        this.sm.config.windupDuration = nextPhase === 3 ? 0.46 : 0.52;
        if (nextPhase === 3) {
          this.gear5ShieldUp = true;
          this.dragonShieldMesh.visible = true;
        }
        this.onPhaseChange?.(nextPhase);
      }
    }
    return { ...res, shieldBroken: broke };
  }

  public override shouldHitPlayer(playerPos: THREE.Vector3): boolean {
    if (!this.alive || this.sm.state !== 'ATTACK' || this.sm.hasDealtAttackHit) return false;
    const reach = this.phase >= 2 ? 5.2 : 4.2;
    const dist = Math.hypot(playerPos.x - this.position.x, playerPos.z - this.position.z);
    if (dist <= reach) {
      this.sm.hasDealtAttackHit = true;
      return true;
    }
    return false;
  }

  protected stepBehavior(
    dt: number,
    state: EnemyState,
    toPlayerX: number,
    toPlayerZ: number,
    distToPlayer: number,
  ): void {
    if (this.vulnerableTimer > 0) {
      this.vulnerableTimer = Math.max(0, this.vulnerableTimer - dt);
      if (this.vulnerableTimer === 0) this.vulnerable = false;
    }
    if (distToPlayer < 0.01) return;
    const nx = toPlayerX / distToPlayer;
    const nz = toPlayerZ / distToPlayer;

    if (state === 'CHASE') {
      const speed = this.phase === 3 ? 4.6 : this.phase === 2 ? 4.0 : 3.4;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, nx * speed, Math.min(1, 5 * dt));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, nz * speed, Math.min(1, 5 * dt));
      this.facingYaw = Math.atan2(nx, nz);
    } else if (state === 'WINDUP') {
      this.velocity.x *= 0.78;
      this.velocity.z *= 0.78;
      this.facingYaw = Math.atan2(nx, nz);
      this.slamRadius = 0;
    } else if (state === 'ATTACK') {
      if (this.sm.stateTimer === 0) {
        this.onSlam?.();
        if (this.phase >= 2 && !this.gear5ShieldUp) {
          this.vulnerable = true;
          this.vulnerableTimer = 1.6;
        }
      }
      this.slamRadius = Math.min(6.0, this.slamRadius + dt * 22);
    } else {
      this.velocity.x *= 0.85;
      this.velocity.z *= 0.85;
    }
  }

  protected stepVisuals(dt: number, state: EnemyState): void {
    const flap = Math.sin(performance.now() * 0.005) * 0.28;
    this.wingL.rotation.z = flap;
    this.wingR.rotation.z = -flap;

    if (this.dragonShieldMesh.visible) {
      this.dragonShieldMesh.rotation.y += dt * 1.5;
    }

    if (state === 'WINDUP') {
      const p = Math.min(1, this.sm.stateTimer / this.sm.config.windupDuration);
      this.telegraphRing.visible = true;
      this.telegraphRing.scale.setScalar(1.0 + p * 1.1);
      this.slamRing.visible = false;
    } else if (state === 'ATTACK') {
      this.telegraphRing.visible = false;
      this.slamRing.visible = true;
      this.slamRing.scale.setScalar(Math.max(0.6, this.slamRadius));
    } else {
      this.telegraphRing.visible = false;
      this.slamRing.visible = false;
    }

    this.weakPointRing.visible = this.vulnerable;
    if (this.vulnerable) this.weakPointRing.rotation.z += dt * 6.5;

    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      this.bodyMat.emissive.set('#ffffff');
      this.bodyMat.emissiveIntensity = 0.8;
    } else if (this.phase === 3) {
      this.bodyMat.emissive.set('#dc2626');
      this.bodyMat.emissiveIntensity = 0.38;
    } else {
      this.bodyMat.emissive.set('#000000');
      this.bodyMat.emissiveIntensity = 0;
    }
  }
}
