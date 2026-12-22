import * as THREE from 'three';
import type { EnemyState } from '../core/types';
import { Enemy } from './Enemy';

/**
 * Fishman Brawler: webbed fists, fin crest and a heavy water-charged punch.
 * Spawns on Island 3 (Underwater Cove) and later islands.
 */
export class FishmanBrawler extends Enemy {
  private bobTime = 0;
  private readonly fistPivot = new THREE.Group();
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
      'fishman_brawler',
      'FISHMAN BRAWLER',
      spawn,
      150,
      0.62,
      2.1,
      {
        detectRange: 14,
        attackRange: 2.7,
        windupDuration: 0.44,
        attackDuration: 0.24,
        recoverDuration: 0.95,
        staggerDuration: 0.32,
      },
    );
    this.willpower = 26;
    this.attackElement = 'water';

    this.bodyMat = new THREE.MeshStandardMaterial({ color: '#0e7490', roughness: 0.5 });
    const finMat = new THREE.MeshStandardMaterial({ color: '#67e8f9', roughness: 0.5 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: '#a5f3fc', roughness: 0.6 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#164e63', roughness: 0.65 });
    const wrapMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.75 });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.44, 0.58, 8, 14), this.bodyMat);
    torso.position.y = 1.12;
    torso.castShadow = true;
    this.visual.add(torso);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), bellyMat);
    belly.position.set(0, 1.02, 0.25);
    belly.scale.set(1, 1.25, 0.55);
    this.visual.add(belly);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 12), this.bodyMat);
    head.position.y = 1.78;
    head.castShadow = true;
    this.visual.add(head);

    // Fin crest on the head
    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.55, 5), finMat);
    crest.position.set(0, 2.12, -0.05);
    crest.rotation.x = -0.25;
    crest.castShadow = true;
    this.visual.add(crest);

    const eyeGeo = new THREE.SphereGeometry(0.055, 8, 8);
    for (const sx of [-0.13, 0.13]) {
      const eye = new THREE.Mesh(eyeGeo, darkMat);
      eye.position.set(sx, 1.82, 0.3);
      this.visual.add(eye);
    }

    // Side fins
    for (const side of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 4), finMat);
      fin.position.set(side * 0.58, 1.58, -0.18);
      fin.rotation.z = side * -0.9;
      this.visual.add(fin);
    }

    // Big wrapped fists
    this.fistPivot.position.set(0.62, 1.18, 0.1);
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), this.bodyMat);
    const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.16, 10), wrapMat);
    wrap.rotation.x = Math.PI / 2;
    wrap.position.z = 0.12;
    this.fistPivot.add(fist, wrap);
    this.visual.add(this.fistPivot);

    const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.44, 6, 10), this.bodyMat);
    armL.position.set(-0.58, 1.16, 0.05);
    this.visual.add(armL);

    const legGeo = new THREE.CapsuleGeometry(0.14, 0.36, 6, 10);
    this.leftLeg = new THREE.Mesh(legGeo, darkMat);
    this.leftLeg.position.set(-0.2, 0.34, 0);
    this.rightLeg = new THREE.Mesh(legGeo, darkMat);
    this.rightLeg.position.set(0.2, 0.34, 0);
    this.visual.add(this.leftLeg, this.rightLeg);
  }

  public override shouldHitPlayer(playerPos: THREE.Vector3): boolean {
    if (!this.alive || this.sm.state !== 'ATTACK' || this.sm.hasDealtAttackHit) return false;
    const dist = Math.hypot(playerPos.x - this.position.x, playerPos.z - this.position.z);
    if (dist <= 2.75) {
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
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, nx * 4.9, Math.min(1, 8 * dt));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, nz * 4.9, Math.min(1, 8 * dt));
      this.facingYaw = Math.atan2(nx, nz);
    } else if (state === 'WINDUP') {
      this.velocity.x *= 0.8;
      this.velocity.z *= 0.8;
      this.facingYaw = Math.atan2(nx, nz);
    } else if (state === 'ATTACK' && !this.sm.hasDealtAttackHit) {
      this.velocity.x = nx * 7.2;
      this.velocity.z = nz * 7.2;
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
      this.fistPivot.position.z = 0.1 - p * 0.35;
      this.fistPivot.scale.setScalar(1 + p * 0.28);
      this.telegraphRing.visible = true;
      this.telegraphRing.scale.setScalar(0.85 + p * 0.4);
    } else if (state === 'ATTACK') {
      this.fistPivot.position.z = 0.5;
      this.telegraphRing.visible = false;
    } else {
      this.fistPivot.position.z = 0.1;
      this.fistPivot.scale.setScalar(1);
      this.telegraphRing.visible = false;
    }

    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      this.bodyMat.emissive.set('#ffffff');
      this.bodyMat.emissiveIntensity = 0.9;
    } else if (state === 'WINDUP') {
      this.bodyMat.emissive.set('#22d3ee');
      this.bodyMat.emissiveIntensity = 0.45;
    } else {
      this.bodyMat.emissive.set('#000000');
      this.bodyMat.emissiveIntensity = 0;
    }
  }
}
