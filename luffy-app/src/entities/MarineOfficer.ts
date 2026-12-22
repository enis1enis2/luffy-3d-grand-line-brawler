import * as THREE from 'three';
import type { EnemyState } from '../core/types';
import { Enemy, type HitResult } from './Enemy';

/**
 * Marine Officer boss used on Islands 2 and 4.
 * Original moveset: anchor-chain sweeps and steel gauntlet bursts (no canon ice powers).
 * Island 2 = Marine Captain, Island 4 = Marine Vice Admiral.
 */
export class MarineOfficer extends Enemy {
  public phase: 1 | 2 | 3 = 1;
  public vulnerable = false;
  private vulnerableTimer = 0;
  private bobTime = 0;
  private burstRadius = 0;
  private readonly burstRing: THREE.Mesh;
  private readonly weakPointRing: THREE.Mesh;
  private readonly leftLeg: THREE.Mesh;
  private readonly rightLeg: THREE.Mesh;
  private onPhaseChange?: (phase: 1 | 2 | 3) => void;
  private onBurst?: () => void;

  constructor(
    scene: THREE.Scene,
    id: string,
    spawn: { x: number; y: number; z: number },
    callbacks: { onPhaseChange?: (phase: 1 | 2 | 3) => void; onBurst?: () => void } = {},
    kind: 'marine_captain' | 'marine_vice_admiral' = 'marine_captain',
    displayName = 'MARINE CAPTAIN',
  ) {
    super(
      scene,
      id,
      kind,
      displayName,
      spawn,
      540,
      0.86,
      2.9,
      {
        detectRange: 14,
        attackRange: 4.5,
        windupDuration: 0.48,
        attackDuration: 0.26,
        recoverDuration: 0.96,
        staggerDuration: 0.3,
      },
    );
    this.onPhaseChange = callbacks.onPhaseChange;
    this.onBurst = callbacks.onBurst;
    this.isBoss = true;
    this.dormant = true;
    this.willpower = Infinity;
    this.attackElement = 'blunt';

    this.bodyMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 });
    const suitMat = new THREE.MeshStandardMaterial({ color: '#1e3a8a', roughness: 0.5 });
    const goldMat = new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.7, roughness: 0.28 });
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      metalness: 0.75,
      roughness: 0.28,
      emissive: '#475569',
      emissiveIntensity: 0.35,
    });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#e6b894', roughness: 0.6 });

    // Tall admiral coat torso
    const coat = new THREE.Mesh(new THREE.CapsuleGeometry(0.6, 0.92, 10, 16), this.bodyMat);
    coat.position.y = 1.55;
    coat.castShadow = true;
    this.visual.add(coat);

    const cape = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.0, 0.16), this.bodyMat);
    cape.position.set(0, 1.55, -0.68);
    cape.rotation.x = 0.15;
    cape.castShadow = true;
    this.visual.add(cape);

    // Gold epaulettes
    const epL = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), goldMat);
    epL.position.set(-0.68, 2.15, 0);
    const epR = epL.clone();
    epR.position.x = 0.68;
    this.visual.add(epL, epR);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 12), skinMat);
    head.position.y = 2.48;
    this.visual.add(head);

    const shades = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.16), new THREE.MeshStandardMaterial({ color: '#0f172a' }));
    shades.position.set(0, 2.52, 0.34);
    this.visual.add(shades);

    // Heavy steel gauntlets with hanging anchor-chain links
    const fistL = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 10), steelMat);
    fistL.position.set(-0.78, 1.38, 0.25);
    const fistR = fistL.clone();
    fistR.position.x = 0.78;
    this.visual.add(fistL, fistR);
    for (let i = 0; i < 4; i++) {
      const link = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.045, 6, 10), steelMat);
      link.position.set(0.9, 1.02 - i * 0.2, 0.3);
      link.rotation.y = i % 2 === 0 ? 0 : Math.PI / 2;
      this.visual.add(link);
    }

    const legGeo = new THREE.CapsuleGeometry(0.18, 0.52, 8, 12);
    this.leftLeg = new THREE.Mesh(legGeo, suitMat);
    this.leftLeg.position.set(-0.28, 0.48, 0);
    this.rightLeg = new THREE.Mesh(legGeo, suitMat);
    this.rightLeg.position.set(0.28, 0.48, 0);
    this.visual.add(this.leftLeg, this.rightLeg);

    this.burstRing = new THREE.Mesh(
      new THREE.RingGeometry(0.8, 1.3, 32),
      new THREE.MeshBasicMaterial({
        color: '#93c5fd',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      }),
    );
    this.burstRing.rotation.x = -Math.PI / 2;
    this.burstRing.position.y = 0.08;
    this.burstRing.visible = false;
    this.root.add(this.burstRing);

    this.weakPointRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.07, 8, 20),
      new THREE.MeshBasicMaterial({ color: '#fde047' }),
    );
    this.weakPointRing.rotation.x = Math.PI / 2;
    this.weakPointRing.position.y = 3.2;
    this.weakPointRing.visible = false;
    this.visual.add(this.weakPointRing);
  }

  protected override onRespawn(): void {
    this.phase = 1;
    this.vulnerable = false;
    this.vulnerableTimer = 0;
    this.bobTime = 0;
    this.burstRadius = 0;
    this.burstRing.visible = false;
    this.weakPointRing.visible = false;
    this.bodyMat.emissive.set('#000000');
    this.bodyMat.emissiveIntensity = 0;
  }

  public override receiveHit(
    amount: number,
    knockDir: THREE.Vector3,
    knockback: number,
    attackerPos: THREE.Vector3,
    breaksShield: boolean,
  ): HitResult {
    const mult = this.vulnerable ? 1.6 : 1.0;
    const res = super.receiveHit(Math.round(amount * mult), knockDir, knockback * 0.38, attackerPos, breaksShield);
    if (res.applied && !res.killed) {
      const ratio = this.hp / this.maxHp;
      const nextPhase: 1 | 2 | 3 = ratio <= 0.33 ? 3 : ratio <= 0.66 ? 2 : 1;
      if (nextPhase !== this.phase) {
        this.phase = nextPhase;
        this.sm.config.recoverDuration = nextPhase === 3 ? 0.72 : 0.84;
        this.sm.config.windupDuration = nextPhase === 3 ? 0.38 : 0.43;
        this.onPhaseChange?.(nextPhase);
      }
      if (!breaksShield && !this.vulnerable && this.sm.state === 'STAGGER') {
        this.sm.stateTimer = this.sm.config.staggerDuration * 0.6;
      }
    }
    return res;
  }

  public override shouldHitPlayer(playerPos: THREE.Vector3): boolean {
    if (!this.alive || this.sm.state !== 'ATTACK' || this.sm.hasDealtAttackHit) return false;
    const reach = this.phase >= 2 ? 5.0 : 3.9;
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
      const speed = this.phase === 3 ? 5.9 : this.phase === 2 ? 5.0 : 4.2;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, nx * speed, Math.min(1, 8 * dt));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, nz * speed, Math.min(1, 8 * dt));
      this.facingYaw = Math.atan2(nx, nz);
    } else if (state === 'WINDUP') {
      this.velocity.x *= 0.76;
      this.velocity.z *= 0.76;
      this.facingYaw = Math.atan2(nx, nz);
      this.burstRadius = 0;
    } else if (state === 'ATTACK') {
      if (this.sm.stateTimer === 0) {
        this.onBurst?.();
        if (this.phase >= 2) {
          this.vulnerable = true;
          this.vulnerableTimer = 1.45;
        }
        this.velocity.x = nx * (this.phase === 3 ? 16 : 11);
        this.velocity.z = nz * (this.phase === 3 ? 16 : 11);
      }
      this.burstRadius = Math.min(5.2, this.burstRadius + dt * 22);
    } else {
      this.velocity.x *= 0.84;
      this.velocity.z *= 0.84;
    }
  }

  protected stepVisuals(dt: number, state: EnemyState): void {
    const speedXZ = Math.hypot(this.velocity.x, this.velocity.z);
    if (state === 'CHASE' && speedXZ > 0.4) {
      this.bobTime += dt * speedXZ * 1.5;
      const swing = Math.sin(this.bobTime) * 0.45;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
    } else {
      this.leftLeg.rotation.x *= 0.85;
      this.rightLeg.rotation.x *= 0.85;
    }

    if (state === 'WINDUP') {
      const p = Math.min(1, this.sm.stateTimer / this.sm.config.windupDuration);
      this.telegraphRing.visible = true;
      this.telegraphRing.scale.setScalar(0.95 + p * 0.95);
      this.burstRing.visible = false;
    } else if (state === 'ATTACK') {
      this.telegraphRing.visible = false;
      if (this.phase >= 2) {
        this.burstRing.visible = true;
        this.burstRing.scale.setScalar(Math.max(0.5, this.burstRadius));
      }
    } else {
      this.telegraphRing.visible = false;
      this.burstRing.visible = false;
    }

    this.weakPointRing.visible = this.vulnerable;
    if (this.vulnerable) this.weakPointRing.rotation.z += dt * 7;

    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      this.bodyMat.emissive.set('#ffffff');
      this.bodyMat.emissiveIntensity = 0.85;
    } else if (this.vulnerable) {
      this.bodyMat.emissive.set('#facc15');
      this.bodyMat.emissiveIntensity = 0.35;
    } else if (this.phase === 3) {
      this.bodyMat.emissive.set('#0284c7');
      this.bodyMat.emissiveIntensity = 0.42;
    } else {
      this.bodyMat.emissive.set('#000000');
      this.bodyMat.emissiveIntensity = 0;
    }
  }
}
