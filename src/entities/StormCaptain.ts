import * as THREE from 'three';
import type { DamageElement, EnemyState } from '../core/types';
import { Enemy, type HitResult } from './Enemy';

/**
 * Island 5 Boss: Storm Captain (original storm pirate captain).
 * 3 phases. Cycles heavy staff (blunt), wind, water, and lightning attacks.
 * Lightning is a visual hazard that deals 0 damage to Luffy's rubber body.
 * Phase 2+ opens a weak-point window after every slam, and phase 3 charges.
 */
export class StormCaptain extends Enemy {
  public phase: 1 | 2 | 3 = 1;
  public vulnerable = false;
  private lastState: EnemyState = 'IDLE';
  private attackCounter = 0;
  private vulnerableTimer = 0;
  private bobTime = 0;
  private slamRadius = 0;
  private readonly tridentPivot = new THREE.Group();
  private readonly shockwaveRing: THREE.Mesh;
  private readonly weakPointRing: THREE.Mesh;
  private readonly leftLeg: THREE.Mesh;
  private readonly rightLeg: THREE.Mesh;
  private readonly orbPivot = new THREE.Group();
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
      'storm_captain',
      'STORM CAPTAIN',
      spawn,
      700,
      0.95,
      3.1,
      {
        detectRange: 14,
        attackRange: 3.9,
        windupDuration: 0.46,
        attackDuration: 0.28,
        recoverDuration: 0.95,
        staggerDuration: 0.32,
      },
    );
    this.onPhaseChange = callbacks.onPhaseChange;
    this.onSlam = callbacks.onSlam;
    this.isBoss = true;
    this.dormant = true;
    this.willpower = Infinity;
    this.attackElement = 'blunt';

    this.bodyMat = new THREE.MeshStandardMaterial({ color: '#1e3a8a', roughness: 0.45 });
    const capeMat = new THREE.MeshStandardMaterial({ color: '#0e7490', roughness: 0.6 });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#d6b08c', roughness: 0.65 });
    const trimMat = new THREE.MeshStandardMaterial({
      color: '#22d3ee',
      emissive: '#0891b2',
      emissiveIntensity: 0.6,
      metalness: 0.5,
      roughness: 0.3,
    });
    const metalMat = new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.8, roughness: 0.25 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.7 });

    // Storm coat torso
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.72, 0.86, 10, 16), this.bodyMat);
    torso.position.y = 1.65;
    torso.castShadow = true;
    this.visual.add(torso);

    // Lightning trim belt
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.1, 8, 18), trimMat);
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 1.2;
    this.visual.add(belt);

    // Shoulder guards
    for (const side of [-1, 1]) {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), metalMat);
      pad.scale.set(1.15, 0.7, 1.1);
      pad.position.set(side * 0.82, 2.2, 0);
      pad.castShadow = true;
      this.visual.add(pad);
    }

    // Cape
    const cape = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.9, 0.16), capeMat);
    cape.position.set(0, 1.5, -0.78);
    cape.rotation.x = 0.16;
    cape.castShadow = true;
    this.visual.add(cape);

    // Head + storm hood
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.44, 16, 14), skinMat);
    head.position.y = 2.6;
    head.castShadow = true;
    this.visual.add(head);

    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.52, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), this.bodyMat);
    hood.position.y = 2.72;
    this.visual.add(hood);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.09, 0.14), trimMat);
    visor.position.set(0, 2.64, 0.4);
    this.visual.add(visor);

    // Three-pronged lightning trident
    this.tridentPivot.position.set(0.95, 1.75, 0.1);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.9, 8), darkMat);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.set(0, 0, 1.25);
    shaft.castShadow = true;
    this.tridentPivot.add(shaft);
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, 0.12), metalMat);
    crossbar.position.set(0, 0, 2.65);
    this.tridentPivot.add(crossbar);
    for (const side of [-1, 0, 1]) {
      const prong = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.78, 6), trimMat);
      prong.rotation.x = Math.PI / 2;
      prong.position.set(side * 0.42, 0, 3.0);
      this.tridentPivot.add(prong);
    }
    this.visual.add(this.tridentPivot);

    // Floating storm orbs
    this.orbPivot.position.y = 2.1;
    for (let i = 0; i < 3; i++) {
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), trimMat);
      const a = (i / 3) * Math.PI * 2;
      orb.position.set(Math.cos(a) * 1.15, 0.6 + (i % 2) * 0.3, Math.sin(a) * 1.15);
      this.orbPivot.add(orb);
    }
    this.visual.add(this.orbPivot);

    // Legs
    const legGeo = new THREE.CapsuleGeometry(0.22, 0.52, 8, 12);
    this.leftLeg = new THREE.Mesh(legGeo, darkMat);
    this.leftLeg.position.set(-0.34, 0.5, 0);
    this.leftLeg.castShadow = true;
    this.rightLeg = new THREE.Mesh(legGeo, darkMat);
    this.rightLeg.position.set(0.34, 0.5, 0);
    this.rightLeg.castShadow = true;
    this.visual.add(this.leftLeg, this.rightLeg);

    // Phase 2/3 ground shockwave ring
    this.shockwaveRing = new THREE.Mesh(
      new THREE.RingGeometry(0.8, 1.25, 32),
      new THREE.MeshBasicMaterial({
        color: '#22d3ee',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      }),
    );
    this.shockwaveRing.rotation.x = -Math.PI / 2;
    this.shockwaveRing.position.y = 0.07;
    this.shockwaveRing.visible = false;
    this.root.add(this.shockwaveRing);

    // Dizzy weak-point ring above head
    this.weakPointRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.07, 8, 20),
      new THREE.MeshBasicMaterial({ color: '#67e8f9' }),
    );
    this.weakPointRing.rotation.x = Math.PI / 2;
    this.weakPointRing.position.y = 3.55;
    this.weakPointRing.visible = false;
    this.visual.add(this.weakPointRing);
  }

  protected override onRespawn(): void {
    this.phase = 1;
    this.vulnerable = false;
    this.vulnerableTimer = 0;
    this.bobTime = 0;
    this.lastState = 'IDLE';
    this.attackCounter = 0;
    this.slamRadius = 0;
    this.attackElement = 'blunt';
    this.tridentPivot.rotation.x = 0;
    this.shockwaveRing.visible = false;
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
    const mult = this.vulnerable ? 1.55 : 1.0;
    const res = super.receiveHit(
      Math.round(amount * mult),
      knockDir,
      knockback * 0.42, // Boss has poise
      attackerPos,
      breaksShield,
    );

    if (res.applied && !res.killed) {
      const ratio = this.hp / this.maxHp;
      const nextPhase: 1 | 2 | 3 = ratio <= 0.33 ? 3 : ratio <= 0.66 ? 2 : 1;
      if (nextPhase !== this.phase) {
        this.phase = nextPhase;
        this.sm.config.recoverDuration = nextPhase === 3 ? 0.82 : 1.02;
        this.sm.config.windupDuration = nextPhase === 3 ? 0.42 : 0.48;
        this.onPhaseChange?.(nextPhase);
      }
      if (!breaksShield && !this.vulnerable && this.sm.state === 'STAGGER') {
        this.sm.stateTimer = this.sm.config.staggerDuration * 0.55;
      }
    }

    return res;
  }

  public override shouldHitPlayer(playerPos: THREE.Vector3): boolean {
    if (!this.alive || this.sm.state !== 'ATTACK' || this.sm.hasDealtAttackHit) return false;
    const reach = this.phase >= 2 ? 4.6 : 3.7;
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
    if (state !== this.lastState) {
      if (state === 'WINDUP') {
        const cycles: DamageElement[] =
          this.phase === 1
            ? ['blunt', 'wind']
            : this.phase === 2
              ? ['blunt', 'water', 'lightning', 'wind']
              : ['water', 'blunt', 'lightning', 'wind'];
        this.attackElement = cycles[this.attackCounter % cycles.length];
        this.attackCounter += 1;
      }
      this.lastState = state;
    }

    if (this.vulnerableTimer > 0) {
      this.vulnerableTimer = Math.max(0, this.vulnerableTimer - dt);
      if (this.vulnerableTimer === 0) {
        this.vulnerable = false;
      }
    }

    if (state === 'CHASE' && distToPlayer > 0.01) {
      const nx = toPlayerX / distToPlayer;
      const nz = toPlayerZ / distToPlayer;
      const speed = this.phase === 3 ? 5.5 : this.phase === 2 ? 4.7 : 3.9;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, nx * speed, Math.min(1, 6 * dt));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, nz * speed, Math.min(1, 6 * dt));
      this.facingYaw = Math.atan2(nx, nz);
    } else if (state === 'WINDUP' && distToPlayer > 0.01) {
      this.velocity.x *= 0.78;
      this.velocity.z *= 0.78;
      this.facingYaw = Math.atan2(toPlayerX, toPlayerZ);
      this.slamRadius = 0;
    } else if (state === 'ATTACK') {
      if (this.sm.stateTimer === 0) {
        this.onSlam?.();
        if (this.phase >= 2) {
          this.vulnerable = true;
          this.vulnerableTimer = 1.5;
        }
      }
      if (this.phase === 3) {
        this.velocity.x = Math.sin(this.facingYaw) * 6.4;
        this.velocity.z = Math.cos(this.facingYaw) * 6.4;
      }
      this.slamRadius = Math.min(4.8, this.slamRadius + dt * 18);
    } else {
      this.velocity.x *= 0.84;
      this.velocity.z *= 0.84;
    }
  }

  protected stepVisuals(dt: number, state: EnemyState): void {
    const speedXZ = Math.hypot(this.velocity.x, this.velocity.z);
    if (state === 'CHASE' && speedXZ > 0.4) {
      this.bobTime += dt * speedXZ * 1.35;
      const swing = Math.sin(this.bobTime) * 0.42;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
    } else {
      this.leftLeg.rotation.x *= 0.85;
      this.rightLeg.rotation.x *= 0.85;
    }

    this.orbPivot.rotation.y += dt * (this.phase === 3 ? 3.4 : 1.8);
    this.orbPivot.position.y = 2.1 + Math.sin(performance.now() * 0.003) * 0.12;

    if (state === 'WINDUP') {
      const p = Math.min(1, this.sm.stateTimer / this.sm.config.windupDuration);
      const ringMat = this.telegraphRing.material as THREE.MeshBasicMaterial;
      ringMat.color.set(
        this.attackElement === 'lightning'
          ? '#fde047'
          : this.attackElement === 'water'
            ? '#38bdf8'
            : this.attackElement === 'wind'
              ? '#a7f3d0'
              : '#f97316',
      );
      this.tridentPivot.rotation.x = -1.55 * p;
      this.telegraphRing.visible = true;
      this.telegraphRing.scale.setScalar(0.95 + p * 0.9);
      this.shockwaveRing.visible = false;
    } else if (state === 'ATTACK') {
      this.tridentPivot.rotation.x = 0.72;
      this.telegraphRing.visible = false;
      if (this.phase >= 2) {
        this.shockwaveRing.visible = true;
        this.shockwaveRing.scale.setScalar(Math.max(0.5, this.slamRadius));
      }
    } else {
      this.tridentPivot.rotation.x *= 0.84;
      this.telegraphRing.visible = false;
      this.shockwaveRing.visible = false;
    }

    this.weakPointRing.visible = this.vulnerable;
    if (this.vulnerable) {
      this.weakPointRing.rotation.z += dt * 7;
    }

    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      this.bodyMat.emissive.set('#ffffff');
      this.bodyMat.emissiveIntensity = 0.9;
    } else if (this.vulnerable) {
      this.bodyMat.emissive.set('#67e8f9');
      this.bodyMat.emissiveIntensity = 0.35;
    } else if (this.phase === 3) {
      this.bodyMat.emissive.set('#7c3aed');
      this.bodyMat.emissiveIntensity = 0.35;
    } else if (state === 'WINDUP') {
      this.bodyMat.emissive.set('#22d3ee');
      this.bodyMat.emissiveIntensity = 0.35;
    } else {
      this.bodyMat.emissive.set('#000000');
      this.bodyMat.emissiveIntensity = 0;
    }
  }
}
