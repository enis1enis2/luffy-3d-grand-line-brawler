import * as THREE from 'three';
import type { EnemyState } from '../core/types';
import { Enemy } from './Enemy';

export class MarineGrunt extends Enemy {
  private bobTime = 0;
  private readonly swordPivot = new THREE.Group();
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
      'marine_grunt',
      'MARINE GRUNT',
      spawn,
      125,
      0.54,
      1.95,
      {
        detectRange: 12,
        attackRange: 2.45,
        windupDuration: 0.38,
        attackDuration: 0.22,
        recoverDuration: 0.82,
        staggerDuration: 0.28,
      },
    );

    this.attackElement = 'blade';
    this.willpower = 12;
    this.bodyMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.6 });
    const blueMat = new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.55 });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#e6b894', roughness: 0.65 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.7 });
    const steelMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.75, roughness: 0.25 });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 0.54, 8, 14), this.bodyMat);
    torso.position.y = 1.1;
    torso.castShadow = true;
    this.visual.add(torso);

    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.08, 8, 14), blueMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 1.4;
    this.visual.add(scarf);

    const pants = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.39, 0.36, 14), blueMat);
    pants.position.y = 0.65;
    pants.castShadow = true;
    this.visual.add(pants);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.33, 14, 12), skinMat);
    head.position.y = 1.68;
    head.castShadow = true;
    this.visual.add(head);

    const eyeGeo = new THREE.SphereGeometry(0.04, 8, 8);
    const eyeL = new THREE.Mesh(eyeGeo, darkMat);
    eyeL.position.set(-0.1, 1.7, 0.28);
    const eyeR = new THREE.Mesh(eyeGeo, darkMat);
    eyeR.position.set(0.1, 1.7, 0.28);
    this.visual.add(eyeL, eyeR);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.32, 0.22, 16), this.bodyMat);
    cap.position.y = 1.97;
    cap.castShadow = true;
    this.visual.add(cap);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.28), blueMat);
    visor.position.set(0, 1.88, 0.26);
    this.visual.add(visor);

    const armGeo = new THREE.CapsuleGeometry(0.1, 0.42, 6, 10);
    const leftArm = new THREE.Mesh(armGeo, this.bodyMat);
    leftArm.position.set(-0.48, 1.12, 0);
    leftArm.castShadow = true;
    const rightArm = new THREE.Mesh(armGeo, this.bodyMat);
    rightArm.position.set(0.48, 1.12, 0);
    rightArm.castShadow = true;
    this.visual.add(leftArm, rightArm);

    this.swordPivot.position.set(0.52, 1.15, 0.05);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 1.18), steelMat);
    blade.position.set(0, 0, 0.65);
    blade.castShadow = true;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.1), darkMat);
    guard.position.set(0, 0, 0.1);
    this.swordPivot.add(guard, blade);
    this.visual.add(this.swordPivot);

    const legGeo = new THREE.CapsuleGeometry(0.12, 0.36, 6, 10);
    this.leftLeg = new THREE.Mesh(legGeo, blueMat);
    this.leftLeg.position.set(-0.18, 0.34, 0);
    this.leftLeg.castShadow = true;
    this.rightLeg = new THREE.Mesh(legGeo, blueMat);
    this.rightLeg.position.set(0.18, 0.34, 0);
    this.rightLeg.castShadow = true;
    this.visual.add(this.leftLeg, this.rightLeg);
  }

  public override shouldHitPlayer(playerPos: THREE.Vector3): boolean {
    if (!this.alive || this.sm.state !== 'ATTACK' || this.sm.hasDealtAttackHit) return false;
    const dist = Math.hypot(playerPos.x - this.position.x, playerPos.z - this.position.z);
    if (dist <= 2.45) {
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
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, nx * 4.55, Math.min(1, 9 * dt));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, nz * 4.55, Math.min(1, 9 * dt));
      this.facingYaw = Math.atan2(nx, nz);
    } else if (state === 'WINDUP' && distToPlayer > 0.01) {
      this.velocity.x *= 0.8;
      this.velocity.z *= 0.8;
      this.facingYaw = Math.atan2(toPlayerX, toPlayerZ);
    } else {
      this.velocity.x *= 0.84;
      this.velocity.z *= 0.84;
    }
  }

  protected stepVisuals(dt: number, state: EnemyState): void {
    const speedXZ = Math.hypot(this.velocity.x, this.velocity.z);
    if (state === 'CHASE' && speedXZ > 0.4) {
      this.bobTime += dt * speedXZ * 1.9;
      const swing = Math.sin(this.bobTime) * 0.52;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
    } else {
      this.leftLeg.rotation.x *= 0.85;
      this.rightLeg.rotation.x *= 0.85;
    }

    if (state === 'WINDUP') {
      const p = Math.min(1, this.sm.stateTimer / this.sm.config.windupDuration);
      this.swordPivot.rotation.x = -1.35 * p;
      this.swordPivot.rotation.y = -0.35 * p;
      this.telegraphRing.visible = true;
      this.telegraphRing.scale.setScalar(0.85 + p * 0.35);
    } else if (state === 'ATTACK') {
      this.swordPivot.rotation.x = 0.45;
      this.swordPivot.rotation.y = 0.55;
      this.telegraphRing.visible = false;
    } else {
      this.swordPivot.rotation.x *= 0.85;
      this.swordPivot.rotation.y *= 0.85;
      this.telegraphRing.visible = false;
    }

    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      this.bodyMat.emissive.set('#ffffff');
      this.bodyMat.emissiveIntensity = 0.9;
      this.visual.rotation.z = Math.sin(this.hitFlash * 55) * 0.14;
    } else if (state === 'WINDUP') {
      this.bodyMat.emissive.set('#ff6b6b');
      this.bodyMat.emissiveIntensity = 0.35;
      this.visual.rotation.z = 0;
    } else {
      this.bodyMat.emissive.set('#000000');
      this.bodyMat.emissiveIntensity = 0;
      this.visual.rotation.z = 0;
    }
  }
}
