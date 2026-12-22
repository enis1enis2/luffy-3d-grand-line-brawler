import * as THREE from 'three';
import type { EnemyState } from '../core/types';
import { Enemy } from './Enemy';

/**
 * Cannon Crew: round heavy gunner that fires arcing cannonballs.
 * Best counter: Balloon (B) to reflect cannonballs right back!
 */
export class CannonCrew extends Enemy {
  private readonly onFireCannon?: (origin: THREE.Vector3, velocity: THREE.Vector3) => void;
  private readonly cannonBarrel: THREE.Mesh;
  private readonly tmpOrigin = new THREE.Vector3();
  private readonly tmpVel = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    id: string,
    spawn: { x: number; y: number; z: number },
    onFireCannon?: (origin: THREE.Vector3, velocity: THREE.Vector3) => void,
  ) {
    super(
      scene,
      id,
      'cannon_crew',
      'CANNON CREW',
      spawn,
      145,
      0.72,
      2.0,
      {
        detectRange: 22,
        attackRange: 14.5,
        windupDuration: 0.62,
        attackDuration: 0.25,
        recoverDuration: 1.9,
        staggerDuration: 0.35,
      },
    );
    this.onFireCannon = onFireCannon;
    this.attackElement = 'bullet';
    this.willpower = 22;

    this.bodyMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.58 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.6 });
    const ironMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.72, roughness: 0.28 });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#e2ae86', roughness: 0.65 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', metalness: 0.65, roughness: 0.35 });

    // Round heavy belly torso
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.68, 14, 12), this.bodyMat);
    belly.position.y = 1.05;
    belly.scale.set(1, 0.95, 1);
    belly.castShadow = true;
    this.visual.add(belly);

    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.08, 8, 16), whiteMat);
    stripe.rotation.x = Math.PI / 2;
    stripe.position.y = 1.05;
    this.visual.add(stripe);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), skinMat);
    head.position.y = 1.82;
    head.castShadow = true;
    this.visual.add(head);

    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.2, 12), ironMat);
    helm.position.y = 1.98;
    this.visual.add(helm);

    // Big shoulder-mounted cannon pointing +Z
    this.cannonBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 1.35, 12), ironMat);
    this.cannonBarrel.rotation.x = Math.PI / 2;
    this.cannonBarrel.position.set(0.58, 1.32, 0.52);
    this.cannonBarrel.castShadow = true;

    const muzzle = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.05, 6, 12), brassMat);
    muzzle.position.set(0, 0.68, 0);
    this.cannonBarrel.add(muzzle);
    this.visual.add(this.cannonBarrel);

    const legGeo = new THREE.CylinderGeometry(0.18, 0.2, 0.45, 10);
    const lLeg = new THREE.Mesh(legGeo, ironMat);
    lLeg.position.set(-0.28, 0.24, 0);
    const rLeg = lLeg.clone();
    rLeg.position.x = 0.28;
    this.visual.add(lLeg, rLeg);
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
      const speed = distToPlayer > 11 ? 2.1 : 0.8;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, nx * speed, Math.min(1, 5 * dt));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, nz * speed, Math.min(1, 5 * dt));
      this.facingYaw = Math.atan2(nx, nz);
    } else if (state === 'WINDUP') {
      this.velocity.x *= 0.78;
      this.velocity.z *= 0.78;
      this.facingYaw = Math.atan2(nx, nz);
    } else if (state === 'ATTACK' && !this.sm.hasDealtAttackHit) {
      this.sm.hasDealtAttackHit = true;
      this.tmpOrigin.set(
        this.position.x + nx * 0.9,
        this.position.y + 1.38,
        this.position.z + nz * 0.9,
      );
      this.tmpVel.set(nx * 12.2, 4.4, nz * 12.2);
      this.onFireCannon?.(this.tmpOrigin, this.tmpVel);
      // Recoil hop backward
      this.velocity.x -= nx * 3.8;
      this.velocity.z -= nz * 3.8;
    } else {
      this.velocity.x *= 0.85;
      this.velocity.z *= 0.85;
    }
  }

  protected stepVisuals(dt: number, state: EnemyState): void {
    if (state === 'WINDUP') {
      const p = Math.min(1, this.sm.stateTimer / this.sm.config.windupDuration);
      this.cannonBarrel.position.z = 0.52 - p * 0.25;
      this.telegraphRing.visible = true;
      this.telegraphRing.scale.setScalar(0.85 + p * 0.45);
    } else {
      this.cannonBarrel.position.z = THREE.MathUtils.lerp(this.cannonBarrel.position.z, 0.52, Math.min(1, 10 * dt));
      this.telegraphRing.visible = false;
    }

    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      this.bodyMat.emissive.set('#ffffff');
      this.bodyMat.emissiveIntensity = 0.85;
    } else if (state === 'WINDUP') {
      this.bodyMat.emissive.set('#f97316');
      this.bodyMat.emissiveIntensity = 0.4;
    } else {
      this.bodyMat.emissive.set('#000000');
      this.bodyMat.emissiveIntensity = 0;
    }
  }
}
