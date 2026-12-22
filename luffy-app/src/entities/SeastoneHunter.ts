import * as THREE from 'three';
import type { EnemyState } from '../core/types';
import { Enemy } from './Enemy';

/**
 * Seastone Hunter: armored fighter with glowing cyan cuffs.
 * Hits drain Luffy's stamina and temporarily lock Gears 2–5!
 */
export class SeastoneHunter extends Enemy {
  private bobTime = 0;
  private readonly cuffR: THREE.Mesh;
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
      'seastone_hunter',
      'SEASTONE HUNTER',
      spawn,
      165,
      0.58,
      2.05,
      {
        detectRange: 14,
        attackRange: 2.55,
        windupDuration: 0.44,
        attackDuration: 0.24,
        recoverDuration: 1.05,
        staggerDuration: 0.3,
      },
    );

    this.attackElement = 'seastone';
    this.willpower = 80;
    this.bodyMat = new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.45, metalness: 0.45 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: '#22d3ee',
      emissive: '#06b6d4',
      emissiveIntensity: 0.85,
      roughness: 0.2,
    });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#dfb18d', roughness: 0.65 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.6 });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.56, 8, 14), this.bodyMat);
    torso.position.y = 1.12;
    torso.castShadow = true;
    this.visual.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), skinMat);
    head.position.y = 1.72;
    this.visual.add(head);

    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.35, 0.22, 12), darkMat);
    helm.position.y = 1.88;
    this.visual.add(helm);

    // Glowing Seastone cuff gauntlet on right arm
    this.cuffR = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.42, 10), glowMat);
    this.cuffR.position.set(0.56, 1.12, 0.16);
    this.cuffR.rotation.x = Math.PI / 2;
    this.visual.add(this.cuffR);

    const cuffL = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.28, 10), glowMat);
    cuffL.position.set(-0.52, 1.12, 0);
    this.visual.add(cuffL);

    const legGeo = new THREE.CapsuleGeometry(0.13, 0.36, 6, 10);
    this.leftLeg = new THREE.Mesh(legGeo, darkMat);
    this.leftLeg.position.set(-0.2, 0.35, 0);
    this.rightLeg = new THREE.Mesh(legGeo, darkMat);
    this.rightLeg.position.set(0.2, 0.35, 0);
    this.visual.add(this.leftLeg, this.rightLeg);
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
    if (distToPlayer < 0.01) return;
    const nx = toPlayerX / distToPlayer;
    const nz = toPlayerZ / distToPlayer;

    if (state === 'CHASE') {
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, nx * 4.3, Math.min(1, 8 * dt));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, nz * 4.3, Math.min(1, 8 * dt));
      this.facingYaw = Math.atan2(nx, nz);
    } else if (state === 'WINDUP') {
      this.velocity.x *= 0.8;
      this.velocity.z *= 0.8;
      this.facingYaw = Math.atan2(nx, nz);
    } else if (state === 'ATTACK') {
      this.velocity.x = nx * 8.5;
      this.velocity.z = nz * 8.5;
    } else {
      this.velocity.x *= 0.84;
      this.velocity.z *= 0.84;
    }
  }

  protected stepVisuals(dt: number, state: EnemyState): void {
    const speedXZ = Math.hypot(this.velocity.x, this.velocity.z);
    if (state === 'CHASE' && speedXZ > 0.4) {
      this.bobTime += dt * speedXZ * 1.8;
      const swing = Math.sin(this.bobTime) * 0.5;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
    } else {
      this.leftLeg.rotation.x *= 0.85;
      this.rightLeg.rotation.x *= 0.85;
    }

    if (state === 'WINDUP') {
      const p = Math.min(1, this.sm.stateTimer / this.sm.config.windupDuration);
      this.cuffR.position.z = 0.16 - p * 0.25;
      this.telegraphRing.visible = true;
      this.telegraphRing.scale.setScalar(0.85 + p * 0.4);
    } else if (state === 'ATTACK') {
      this.cuffR.position.z = 0.55;
      this.telegraphRing.visible = false;
    } else {
      this.cuffR.position.z = 0.16;
      this.telegraphRing.visible = false;
    }

    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      this.bodyMat.emissive.set('#ffffff');
      this.bodyMat.emissiveIntensity = 0.85;
    } else if (state === 'WINDUP') {
      this.bodyMat.emissive.set('#06b6d4');
      this.bodyMat.emissiveIntensity = 0.5;
    } else {
      this.bodyMat.emissive.set('#000000');
      this.bodyMat.emissiveIntensity = 0;
    }
  }
}
