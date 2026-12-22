import * as THREE from 'three';
import type { EnemyState } from '../core/types';
import { Enemy } from './Enemy';

/**
 * Clown Pirate: striped outfit, red nose, keeps distance and throws arcing knives.
 * Counter: Gatling rapid hits interrupt and melt them quickly!
 */
export class ClownPirate extends Enemy {
  private bobTime = 0;
  private strafeSign = 1;
  private onThrowKnife?: (origin: THREE.Vector3, velocity: THREE.Vector3) => void;
  private readonly leftLeg: THREE.Mesh;
  private readonly rightLeg: THREE.Mesh;
  private readonly tmpOrigin = new THREE.Vector3();
  private readonly tmpVel = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    id: string,
    spawn: { x: number; y: number; z: number },
    onThrowKnife?: (origin: THREE.Vector3, velocity: THREE.Vector3) => void,
  ) {
    super(
      scene,
      id,
      'clown_pirate',
      'CLOWN PIRATE',
      spawn,
      96,
      0.5,
      1.92,
      {
        detectRange: 12,
        attackRange: 11.5,
        windupDuration: 0.42,
        attackDuration: 0.2,
        recoverDuration: 1.2,
        staggerDuration: 0.3,
      },
    );
    this.onThrowKnife = onThrowKnife;
    this.strafeSign = Math.random() > 0.5 ? 1 : -1;

    this.attackElement = 'blade';
    this.willpower = 18;
    // Striped red/white clown torso
    this.bodyMat = new THREE.MeshStandardMaterial({ color: '#e11d48', roughness: 0.55 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.6 });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#fef2f2', roughness: 0.6 });
    const noseMat = new THREE.MeshStandardMaterial({ color: '#ff2e4c', roughness: 0.35 });
    const blueHairMat = new THREE.MeshStandardMaterial({ color: '#2563eb', roughness: 0.7 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.7 });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.5, 8, 14), this.bodyMat);
    torso.position.y = 1.08;
    torso.castShadow = true;
    this.visual.add(torso);

    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.355, 0.355, 0.16, 14), whiteMat);
    stripe.position.y = 1.1;
    this.visual.add(stripe);

    const ruff = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.08, 8, 14), whiteMat);
    ruff.rotation.x = Math.PI / 2;
    ruff.position.y = 1.4;
    this.visual.add(ruff);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), skinMat);
    head.position.y = 1.66;
    head.castShadow = true;
    this.visual.add(head);

    // Big red nose
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), noseMat);
    nose.position.set(0, 1.64, 0.32);
    this.visual.add(nose);

    const eyeGeo = new THREE.SphereGeometry(0.04, 8, 8);
    const eyeL = new THREE.Mesh(eyeGeo, darkMat);
    eyeL.position.set(-0.11, 1.72, 0.27);
    const eyeR = new THREE.Mesh(eyeGeo, darkMat);
    eyeR.position.set(0.11, 1.72, 0.27);
    this.visual.add(eyeL, eyeR);

    // Blue hair tufts
    const tuftL = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), blueHairMat);
    tuftL.position.set(-0.34, 1.74, -0.02);
    const tuftR = tuftL.clone();
    tuftR.position.x = 0.34;
    this.visual.add(tuftL, tuftR);

    const legGeo = new THREE.CapsuleGeometry(0.11, 0.36, 6, 10);
    this.leftLeg = new THREE.Mesh(legGeo, whiteMat);
    this.leftLeg.position.set(-0.17, 0.34, 0);
    this.rightLeg = new THREE.Mesh(legGeo, this.bodyMat);
    this.rightLeg.position.set(0.17, 0.34, 0);
    this.visual.add(this.leftLeg, this.rightLeg);
  }

  protected stepBehavior(
    dt: number,
    state: EnemyState,
    toPlayerX: number,
    toPlayerZ: number,
    distToPlayer: number,
  ): void {
    if (distToPlayer > 0.01) {
      const nx = toPlayerX / distToPlayer;
      const nz = toPlayerZ / distToPlayer;

      if (state === 'CHASE') {
        // Keep mid-range and strafe sideways
        const moveRad = distToPlayer > 8 ? 1 : distToPlayer < 4.5 ? -0.8 : 0;
        const sx = -nz * this.strafeSign;
        const sz = nx * this.strafeSign;
        const tx = (nx * moveRad + sx * 0.7) * 4.2;
        const tz = (nz * moveRad + sz * 0.7) * 4.2;
        this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, tx, Math.min(1, 7 * dt));
        this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, tz, Math.min(1, 7 * dt));
        this.facingYaw = Math.atan2(nx, nz);
      } else if (state === 'WINDUP') {
        this.velocity.x *= 0.78;
        this.velocity.z *= 0.78;
        this.facingYaw = Math.atan2(nx, nz);
      } else if (state === 'ATTACK' && !this.sm.hasDealtAttackHit) {
        this.sm.hasDealtAttackHit = true;
        this.tmpOrigin.set(this.position.x, this.position.y + 1.35, this.position.z);
        this.tmpVel.set(nx * 16.0, 2.3, nz * 16.0);
        this.onThrowKnife?.(this.tmpOrigin, this.tmpVel);
        this.strafeSign *= -1;
      } else {
        this.velocity.x *= 0.85;
        this.velocity.z *= 0.85;
      }
    }
  }

  protected stepVisuals(dt: number, state: EnemyState): void {
    const speedXZ = Math.hypot(this.velocity.x, this.velocity.z);
    if (state === 'CHASE' && speedXZ > 0.4) {
      this.bobTime += dt * speedXZ * 2.1;
      const swing = Math.sin(this.bobTime) * 0.6;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.visual.position.y = Math.abs(Math.sin(this.bobTime)) * 0.14;
    } else {
      this.leftLeg.rotation.x *= 0.85;
      this.rightLeg.rotation.x *= 0.85;
      this.visual.position.y *= 0.85;
    }

    if (state === 'WINDUP') {
      const p = Math.min(1, this.sm.stateTimer / this.sm.config.windupDuration);
      this.telegraphRing.visible = true;
      this.telegraphRing.scale.setScalar(0.8 + p * 0.4);
    } else {
      this.telegraphRing.visible = false;
    }

    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      this.bodyMat.emissive.set('#ffffff');
      this.bodyMat.emissiveIntensity = 0.9;
    } else if (state === 'WINDUP') {
      this.bodyMat.emissive.set('#facc15');
      this.bodyMat.emissiveIntensity = 0.4;
    } else {
      this.bodyMat.emissive.set('#000000');
      this.bodyMat.emissiveIntensity = 0;
    }
  }
}
