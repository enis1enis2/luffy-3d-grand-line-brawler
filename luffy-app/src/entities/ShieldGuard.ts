import * as THREE from 'three';
import type { EnemyState } from '../core/types';
import { Enemy, type HitResult } from './Enemy';

/**
 * Shield Guard: carries a tall spiked shield that blocks frontal Pistol/Gatling hits.
 * Counter: break the shield with Bazooka (L) or flank from behind!
 */
export class ShieldGuard extends Enemy {
  public shieldIntact = true;
  private bobTime = 0;
  private readonly shieldGroup = new THREE.Group();
  private readonly leftLeg: THREE.Mesh;
  private readonly rightLeg: THREE.Mesh;

  constructor(
    scene: THREE.Scene,
    id: string,
    spawn: { x: number; y: number; z: number },
  ) {
    super(
      scene,
      id,
      'shield_guard',
      'SHIELD GUARD',
      spawn,
      175,
      0.64,
      2.15,
      {
        detectRange: 10,
        attackRange: 2.75,
        windupDuration: 0.44,
        attackDuration: 0.25,
        recoverDuration: 1.0,
        staggerDuration: 0.36,
      },
    );

    this.attackElement = 'blunt';
    this.willpower = 30;
    this.bodyMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.5, metalness: 0.35 });
    const armorDark = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.55 });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#d8ab88', roughness: 0.65 });
    const spikeMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.25, metalness: 0.8 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.4, metalness: 0.5 });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 0.62, 8, 14), this.bodyMat);
    torso.position.y = 1.18;
    torso.castShadow = true;
    this.visual.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), skinMat);
    head.position.y = 1.82;
    this.visual.add(head);

    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.28, 14), armorDark);
    helm.position.y = 1.94;
    helm.castShadow = true;
    this.visual.add(helm);

    const legGeo = new THREE.CapsuleGeometry(0.14, 0.38, 6, 10);
    this.leftLeg = new THREE.Mesh(legGeo, armorDark);
    this.leftLeg.position.set(-0.22, 0.36, 0);
    this.rightLeg = new THREE.Mesh(legGeo, armorDark);
    this.rightLeg.position.set(0.22, 0.36, 0);
    this.visual.add(this.leftLeg, this.rightLeg);

    // Tall spiked shield mounted on the front (+Z)
    const shieldSlab = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.55, 0.2), armorDark);
    shieldSlab.position.set(0, 1.05, 0.68);
    shieldSlab.castShadow = true;
    const shieldRim = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.16, 0.24), trimMat);
    shieldRim.position.set(0, 1.72, 0.68);
    const shieldRimBot = shieldRim.clone();
    shieldRimBot.position.y = 0.38;

    this.shieldGroup.add(shieldSlab, shieldRim, shieldRimBot);
    for (const sx of [-0.36, 0, 0.36]) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.32, 6), spikeMat);
      spike.rotation.x = Math.PI / 2;
      spike.position.set(sx, 1.05, 0.92);
      this.shieldGroup.add(spike);
    }
    this.visual.add(this.shieldGroup);
  }

  protected override onRespawn(): void {
    this.shieldIntact = true;
    this.shieldGroup.visible = true;
  }

  public override receiveHit(
    amount: number,
    knockDir: THREE.Vector3,
    knockback: number,
    attackerPos: THREE.Vector3,
    breaksShield: boolean,
  ): HitResult {
    if (!this.alive) {
      return { applied: false, blocked: false, shieldBroken: false, killed: false, damageDealt: 0 };
    }

    // Check if attack hits from the front while shield is intact
    if (this.shieldIntact) {
      const fx = Math.sin(this.facingYaw);
      const fz = Math.cos(this.facingYaw);
      const ax = attackerPos.x - this.position.x;
      const az = attackerPos.z - this.position.z;
      const len = Math.hypot(ax, az) || 1;
      const dot = (ax / len) * fx + (az / len) * fz;

      if (dot > 0.25) {
        if (breaksShield) {
          this.shieldIntact = false;
          this.shieldGroup.visible = false;
          const res = super.receiveHit(amount, knockDir, knockback, attackerPos, breaksShield);
          return { ...res, shieldBroken: true };
        }
        // Blocked!
        this.velocity.x += knockDir.x * 3.0;
        this.velocity.z += knockDir.z * 3.0;
        this.hitFlash = 0.08;
        return { applied: false, blocked: true, shieldBroken: false, killed: false, damageDealt: 0 };
      }
    }

    return super.receiveHit(amount, knockDir, knockback, attackerPos, breaksShield);
  }

  public override shouldHitPlayer(playerPos: THREE.Vector3): boolean {
    if (!this.alive || this.sm.state !== 'ATTACK' || this.sm.hasDealtAttackHit) return false;
    const dist = Math.hypot(playerPos.x - this.position.x, playerPos.z - this.position.z);
    if (dist <= 2.6) {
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
    if (state === 'CHASE' && distToPlayer > 0.01) {
      const nx = toPlayerX / distToPlayer;
      const nz = toPlayerZ / distToPlayer;
      const speed = this.shieldIntact ? 3.1 : 4.1;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, nx * speed, Math.min(1, 6 * dt));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, nz * speed, Math.min(1, 6 * dt));
      this.facingYaw = Math.atan2(nx, nz);
    } else if (state === 'WINDUP' && distToPlayer > 0.01) {
      this.velocity.x *= 0.8;
      this.velocity.z *= 0.8;
      this.facingYaw = Math.atan2(toPlayerX, toPlayerZ);
    } else if (state === 'ATTACK') {
      // Short shield bash lunge
      this.velocity.x = Math.sin(this.facingYaw) * 6.5;
      this.velocity.z = Math.cos(this.facingYaw) * 6.5;
    } else {
      this.velocity.x *= 0.84;
      this.velocity.z *= 0.84;
    }
  }

  protected stepVisuals(dt: number, state: EnemyState): void {
    const speedXZ = Math.hypot(this.velocity.x, this.velocity.z);
    if (state === 'CHASE' && speedXZ > 0.35) {
      this.bobTime += dt * speedXZ * 1.6;
      const swing = Math.sin(this.bobTime) * 0.4;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
    } else {
      this.leftLeg.rotation.x *= 0.85;
      this.rightLeg.rotation.x *= 0.85;
    }

    if (state === 'WINDUP') {
      const p = Math.min(1, this.sm.stateTimer / this.sm.config.windupDuration);
      this.shieldGroup.position.z = -0.18 * p;
      this.telegraphRing.visible = true;
      this.telegraphRing.scale.setScalar(0.85 + p * 0.38);
    } else if (state === 'ATTACK') {
      this.shieldGroup.position.z = 0.4;
      this.telegraphRing.visible = false;
    } else {
      this.shieldGroup.position.z *= 0.82;
      this.telegraphRing.visible = false;
    }

    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      this.bodyMat.emissive.set('#fde047');
      this.bodyMat.emissiveIntensity = 0.7;
    } else if (state === 'WINDUP') {
      this.bodyMat.emissive.set('#ff6b6b');
      this.bodyMat.emissiveIntensity = 0.35;
    } else {
      this.bodyMat.emissive.set('#000000');
      this.bodyMat.emissiveIntensity = 0;
    }
  }
}
