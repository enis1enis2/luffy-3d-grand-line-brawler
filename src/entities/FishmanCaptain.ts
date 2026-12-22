import * as THREE from 'three';
import type { EnemyState } from '../core/types';
import { Enemy, type HitResult } from './Enemy';

/**
 * Island 3 Boss: Fishman Captain
 * Original water-based boss with three phases, tidal slams and weak-point windows.
 * Keeps Captain Brute as the Island 1 boss only.
 */
export class FishmanCaptain extends Enemy {
  public phase: 1 | 2 | 3 = 1;
  public vulnerable = false;
  private vulnerableTimer = 0;
  private bobTime = 0;
  private slamRadius = 0;
  private readonly tridentPivot = new THREE.Group();
  private readonly shockwaveRing: THREE.Mesh;
  private readonly weakPointRing: THREE.Mesh;
  private readonly leftLeg: THREE.Mesh;
  private readonly rightLeg: THREE.Mesh;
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
      'fishman_captain',
      'FISHMAN CAPTAIN',
      spawn,
      580,
      0.92,
      3.05,
      {
        detectRange: 14,
        attackRange: 3.9,
        windupDuration: 0.5,
        attackDuration: 0.28,
        recoverDuration: 1.0,
        staggerDuration: 0.32,
      },
    );
    this.onPhaseChange = callbacks.onPhaseChange;
    this.onSlam = callbacks.onSlam;
    this.isBoss = true;
    this.dormant = true;
    this.willpower = Infinity;
    this.attackElement = 'water';

    this.bodyMat = new THREE.MeshStandardMaterial({ color: '#0e7490', roughness: 0.48 });
    const finMat = new THREE.MeshStandardMaterial({ color: '#67e8f9', emissive: '#0891b2', emissiveIntensity: 0.4 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: '#cffafe', roughness: 0.6 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#164e63', roughness: 0.65 });
    const goldMat = new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.6, roughness: 0.3 });
    const waterMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.8,
      transparent: true,
      opacity: 0.85,
    });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.76, 0.88, 10, 16), this.bodyMat);
    torso.position.y = 1.68;
    torso.castShadow = true;
    this.visual.add(torso);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), bellyMat);
    belly.position.set(0, 1.5, 0.35);
    belly.scale.set(1, 1.25, 0.5);
    this.visual.add(belly);

    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.1, 8, 18), goldMat);
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 1.2;
    this.visual.add(belt);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 14), this.bodyMat);
    head.position.y = 2.62;
    head.castShadow = true;
    this.visual.add(head);

    // Tall fin crest and cheek fins
    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.95, 5), finMat);
    crest.position.set(0, 3.15, -0.1);
    crest.rotation.x = -0.2;
    crest.castShadow = true;
    this.visual.add(crest);
    for (const side of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.7, 4), finMat);
      fin.position.set(side * 0.56, 2.62, -0.12);
      fin.rotation.z = side * -1.1;
      this.visual.add(fin);
    }
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.35), darkMat);
    jaw.position.set(0, 2.36, 0.36);
    this.visual.add(jaw);

    // Ornate water trident
    this.tridentPivot.position.set(0.95, 1.75, 0.1);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.9, 8), darkMat);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.set(0, 0, 1.25);
    shaft.castShadow = true;
    this.tridentPivot.add(shaft);
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, 0.12), goldMat);
    crossbar.position.set(0, 0, 2.65);
    this.tridentPivot.add(crossbar);
    for (const side of [-1, 0, 1]) {
      const prong = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.78, 6), waterMat);
      prong.rotation.x = Math.PI / 2;
      prong.position.set(side * 0.42, 0, 3.0);
      this.tridentPivot.add(prong);
    }
    this.visual.add(this.tridentPivot);

    const legGeo = new THREE.CapsuleGeometry(0.22, 0.5, 8, 12);
    this.leftLeg = new THREE.Mesh(legGeo, darkMat);
    this.leftLeg.position.set(-0.34, 0.5, 0);
    this.leftLeg.castShadow = true;
    this.rightLeg = new THREE.Mesh(legGeo, darkMat);
    this.rightLeg.position.set(0.34, 0.5, 0);
    this.rightLeg.castShadow = true;
    this.visual.add(this.leftLeg, this.rightLeg);

    this.shockwaveRing = new THREE.Mesh(
      new THREE.RingGeometry(0.8, 1.25, 32),
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      }),
    );
    this.shockwaveRing.rotation.x = -Math.PI / 2;
    this.shockwaveRing.position.y = 0.07;
    this.shockwaveRing.visible = false;
    this.root.add(this.shockwaveRing);

    this.weakPointRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.07, 8, 20),
      new THREE.MeshBasicMaterial({ color: '#fde047' }),
    );
    this.weakPointRing.rotation.x = Math.PI / 2;
    this.weakPointRing.position.y = 3.6;
    this.weakPointRing.visible = false;
    this.visual.add(this.weakPointRing);
  }

  protected override onRespawn(): void {
    this.phase = 1;
    this.vulnerable = false;
    this.vulnerableTimer = 0;
    this.bobTime = 0;
    this.slamRadius = 0;
    this.attackElement = 'water';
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
    const res = super.receiveHit(Math.round(amount * mult), knockDir, knockback * 0.42, attackerPos, breaksShield);
    if (res.applied && !res.killed) {
      const ratio = this.hp / this.maxHp;
      const nextPhase: 1 | 2 | 3 = ratio <= 0.33 ? 3 : ratio <= 0.66 ? 2 : 1;
      if (nextPhase !== this.phase) {
        this.phase = nextPhase;
        this.triggerPhaseBurst();
        this.sm.config.recoverDuration = nextPhase === 3 ? 0.85 : 1.02;
        this.sm.config.windupDuration = nextPhase === 3 ? 0.44 : 0.49;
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
    const reach = this.phase >= 2 ? 4.7 : 3.8;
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
    if (state === 'CHASE' && distToPlayer > 0.01) {
      const nx = toPlayerX / distToPlayer;
      const nz = toPlayerZ / distToPlayer;
      const speed = this.phase === 3 ? 5.4 : this.phase === 2 ? 4.6 : 3.9;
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
          this.vulnerableTimer = 1.6;
        }
      }
      if (this.phase === 3) {
        this.velocity.x = Math.sin(this.facingYaw) * 6.2;
        this.velocity.z = Math.cos(this.facingYaw) * 6.2;
      }
      this.slamRadius = Math.min(5.0, this.slamRadius + dt * 19);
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

    if (state === 'WINDUP') {
      const p = Math.min(1, this.sm.stateTimer / this.sm.config.windupDuration);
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
    if (this.vulnerable) this.weakPointRing.rotation.z += dt * 7;

    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      this.bodyMat.emissive.set('#ffffff');
      this.bodyMat.emissiveIntensity = 0.9;
    } else if (this.vulnerable) {
      this.bodyMat.emissive.set('#facc15');
      this.bodyMat.emissiveIntensity = 0.35;
    } else if (this.phase === 3) {
      this.bodyMat.emissive.set('#0284c7');
      this.bodyMat.emissiveIntensity = 0.38;
    } else if (state === 'WINDUP') {
      this.bodyMat.emissive.set('#22d3ee');
      this.bodyMat.emissiveIntensity = 0.35;
    } else {
      this.bodyMat.emissive.set('#000000');
      this.bodyMat.emissiveIntensity = 0;
    }
  }
}
