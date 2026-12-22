import * as THREE from 'three';
import type { EnemyState } from '../core/types';
import { Enemy, type HitResult } from './Enemy';

/**
 * Island 1 Boss: Captain Brute
 * 3 phases with clear telegraphs and a weak-point dizzy window after heavy slams.
 */
export class CaptainBrute extends Enemy {
  public phase: 1 | 2 | 3 = 1;
  public vulnerable = false;
  private vulnerableTimer = 0;
  private bobTime = 0;
  private slamRadius = 0;
  private readonly clubPivot = new THREE.Group();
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
      'captain_brute',
      'CAPTAIN BRUTE',
      spawn,
      460,
      0.95,
      3.1,
      {
        detectRange: 14,
        attackRange: 3.8,
        windupDuration: 0.48,
        attackDuration: 0.28,
        recoverDuration: 0.98,
        staggerDuration: 0.32,
      },
    );
    this.onPhaseChange = callbacks.onPhaseChange;
    this.onSlam = callbacks.onSlam;
    this.isBoss = true;
    this.dormant = true;
    this.willpower = Infinity;
    this.attackElement = 'blunt';

    this.bodyMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5 });
    const capeMat = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.65 });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#e2ae86', roughness: 0.65 });
    const goldMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.35, metalness: 0.6 });
    const ironMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.35, metalness: 0.7 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.7 });

    // Big barrel-chested torso
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.76, 0.85, 10, 16), this.bodyMat);
    torso.position.y = 1.65;
    torso.castShadow = true;
    this.visual.add(torso);

    // Gold sash belt
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.11, 8, 18), goldMat);
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 1.2;
    this.visual.add(belt);

    // Captain's red cape
    const cape = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.85, 0.18), capeMat);
    cape.position.set(0, 1.55, -0.78);
    cape.rotation.x = 0.14;
    cape.castShadow = true;
    this.visual.add(cape);

    // Head + menacing beard
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 14), skinMat);
    head.position.y = 2.62;
    head.castShadow = true;
    this.visual.add(head);

    const beard = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), darkMat);
    beard.scale.set(1.2, 0.85, 0.85);
    beard.position.set(0, 2.38, 0.25);
    this.visual.add(beard);

    // Tricorne pirate captain hat with gold rim
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.86, 0.34, 3), darkMat);
    hat.position.y = 3.04;
    hat.rotation.y = Math.PI / 6;
    hat.castShadow = true;
    this.visual.add(hat);

    const hatBadge = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), goldMat);
    hatBadge.position.set(0, 3.04, 0.48);
    this.visual.add(hatBadge);

    // Big iron-studded club
    this.clubPivot.position.set(0.95, 1.75, 0.1);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 1.6, 8), new THREE.MeshStandardMaterial({ color: '#78350f' }));
    handle.position.set(0, 0, 0.85);
    handle.rotation.x = Math.PI / 2;
    const headClub = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.22, 1.35, 10), ironMat);
    headClub.position.set(0, 0, 1.85);
    headClub.rotation.x = Math.PI / 2;
    headClub.castShadow = true;
    this.clubPivot.add(handle, headClub);
    this.visual.add(this.clubPivot);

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
        color: '#f97316',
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
      new THREE.MeshBasicMaterial({ color: '#fde047' }),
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
    this.slamRadius = 0;
    this.attackElement = 'blunt';
    this.clubPivot.rotation.x = 0;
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
    // Capture pre-hit state: super.receiveHit may force ALERTED, which would
    // make the STAGGER check below unreachable dead code.
    const wasStaggered = this.sm.state === 'STAGGER';
    const res = super.receiveHit(
      Math.round(amount * mult),
      knockDir,
      knockback * 0.42, // Boss has poise!
      attackerPos,
      breaksShield,
    );

    if (res.applied && !res.killed) {
      const ratio = this.hp / this.maxHp;
      const nextPhase: 1 | 2 | 3 = ratio <= 0.33 ? 3 : ratio <= 0.66 ? 2 : 1;
      if (nextPhase !== this.phase) {
        this.phase = nextPhase;
        this.sm.config.recoverDuration = nextPhase === 3 ? 0.85 : 1.05;
        this.sm.config.windupDuration = nextPhase === 3 ? 0.44 : 0.5;
        this.onPhaseChange?.(nextPhase);
      }
      // Keep boss from being stunlocked during attack windups unless vulnerable/heavy
      if (!breaksShield && !this.vulnerable && wasStaggered) {
        this.sm.stateTimer = this.sm.config.staggerDuration * 0.55;
      }
    }

    return res;
  }

  public override shouldHitPlayer(playerPos: THREE.Vector3): boolean {
    if (!this.alive || this.sm.state !== 'ATTACK' || this.sm.hasDealtAttackHit) return false;
    const reach = this.phase >= 2 ? 4.4 : 3.6;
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
      if (this.vulnerableTimer === 0) {
        this.vulnerable = false;
      }
    }

    if (state === 'CHASE' && distToPlayer > 0.01) {
      const nx = toPlayerX / distToPlayer;
      const nz = toPlayerZ / distToPlayer;
      const speed = this.phase === 3 ? 5.3 : this.phase === 2 ? 4.5 : 3.75;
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
        // After a heavy Phase 2/3 slam, open a short weak-point window
        if (this.phase >= 2) {
          this.vulnerable = true;
          this.vulnerableTimer = 1.6;
        }
      }
      if (this.phase === 3) {
        this.velocity.x = Math.sin(this.facingYaw) * 6.0;
        this.velocity.z = Math.cos(this.facingYaw) * 6.0;
      }
      this.slamRadius = Math.min(4.6, this.slamRadius + dt * 18);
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
      this.clubPivot.rotation.x = -1.6 * p;
      this.telegraphRing.visible = true;
      this.telegraphRing.scale.setScalar(0.95 + p * 0.9);
      this.shockwaveRing.visible = false;
    } else if (state === 'ATTACK') {
      this.clubPivot.rotation.x = 0.7;
      this.telegraphRing.visible = false;
      if (this.phase >= 2) {
        this.shockwaveRing.visible = true;
        this.shockwaveRing.scale.setScalar(Math.max(0.5, this.slamRadius));
      }
    } else {
      this.clubPivot.rotation.x *= 0.84;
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
      this.bodyMat.emissive.set('#facc15');
      this.bodyMat.emissiveIntensity = 0.35;
    } else if (this.phase === 3) {
      this.bodyMat.emissive.set('#dc2626');
      this.bodyMat.emissiveIntensity = 0.3;
    } else if (state === 'WINDUP') {
      this.bodyMat.emissive.set('#f97316');
      this.bodyMat.emissiveIntensity = 0.32;
    } else {
      this.bodyMat.emissive.set('#000000');
      this.bodyMat.emissiveIntensity = 0;
    }
  }
}
