import * as THREE from 'three';
import type { EnemyState } from '../core/types';
import { Enemy } from './Enemy';

/**
 * Blade Assassin: sleek, fast enemy that dashes/teleports before slashing.
 * Best counter: Observation Haki Perfect Dodge (Shift during windup).
 */
export class BladeAssassin extends Enemy {
  private readonly bladePivot = new THREE.Group();
  private didDashThisAttack = false;
  private bobTime = 0;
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
      'blade_assassin',
      'BLADE ASSASSIN',
      spawn,
      105,
      0.48,
      1.95,
      {
        detectRange: 18,
        attackRange: 6.2,
        windupDuration: 0.46,
        attackDuration: 0.24,
        recoverDuration: 1.05,
        staggerDuration: 0.34,
      },
    );

    this.attackElement = 'blade';
    this.willpower = 60;
    this.bodyMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.45 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.35 });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#e2c0a4', roughness: 0.6 });
    const bladeMat = new THREE.MeshStandardMaterial({ color: '#bae6fd', metalness: 0.85, roughness: 0.15 });

    const coat = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.62, 8, 12), this.bodyMat);
    coat.position.y = 1.08;
    coat.castShadow = true;
    this.visual.add(coat);

    const sash = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.055, 6, 14), trimMat);
    sash.rotation.x = Math.PI / 2;
    sash.position.y = 0.95;
    this.visual.add(sash);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.29, 12, 10), skinMat);
    head.position.y = 1.66;
    this.visual.add(head);

    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.26), this.bodyMat);
    mask.position.set(0, 1.56, 0.18);
    this.visual.add(mask);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.12), trimMat);
    visor.position.set(0, 1.71, 0.26);
    this.visual.add(visor);

    this.bladePivot.position.set(0.44, 1.15, 0.05);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 1.45), bladeMat);
    blade.position.set(0, 0, 0.78);
    blade.castShadow = true;
    this.bladePivot.add(blade);
    this.visual.add(this.bladePivot);

    const legGeo = new THREE.CapsuleGeometry(0.1, 0.36, 6, 10);
    this.leftLeg = new THREE.Mesh(legGeo, this.bodyMat);
    this.leftLeg.position.set(-0.15, 0.34, 0);
    this.rightLeg = new THREE.Mesh(legGeo, this.bodyMat);
    this.rightLeg.position.set(0.15, 0.34, 0);
    this.visual.add(this.leftLeg, this.rightLeg);
  }

  public override shouldHitPlayer(playerPos: THREE.Vector3): boolean {
    if (!this.alive || this.sm.state !== 'ATTACK' || this.sm.hasDealtAttackHit) return false;
    const dist = Math.hypot(playerPos.x - this.position.x, playerPos.z - this.position.z);
    if (dist <= 2.65) {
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
      this.didDashThisAttack = false;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, nx * 5.8, Math.min(1, 10 * dt));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, nz * 5.8, Math.min(1, 10 * dt));
      this.facingYaw = Math.atan2(nx, nz);
    } else if (state === 'WINDUP') {
      this.velocity.x *= 0.72;
      this.velocity.z *= 0.72;
      this.facingYaw = Math.atan2(nx, nz);
    } else if (state === 'ATTACK') {
      if (!this.didDashThisAttack) {
        this.didDashThisAttack = true;
        this.velocity.x = nx * 22;
        this.velocity.z = nz * 22;
      }
    } else {
      this.velocity.x *= 0.85;
      this.velocity.z *= 0.85;
    }
  }

  protected stepVisuals(dt: number, state: EnemyState): void {
    const speedXZ = Math.hypot(this.velocity.x, this.velocity.z);
    if (state === 'CHASE' && speedXZ > 0.5) {
      this.bobTime += dt * speedXZ * 2.0;
      const swing = Math.sin(this.bobTime) * 0.65;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
    } else {
      this.leftLeg.rotation.x *= 0.85;
      this.rightLeg.rotation.x *= 0.85;
    }

    if (state === 'WINDUP') {
      const p = Math.min(1, this.sm.stateTimer / this.sm.config.windupDuration);
      this.bladePivot.rotation.y = -1.2 * p;
      this.telegraphRing.visible = true;
      this.telegraphRing.scale.setScalar(0.8 + p * 0.55);
    } else if (state === 'ATTACK') {
      this.bladePivot.rotation.y = 0.8;
      this.telegraphRing.visible = false;
    } else {
      this.bladePivot.rotation.y *= 0.82;
      this.telegraphRing.visible = false;
    }

    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      this.bodyMat.emissive.set('#ffffff');
      this.bodyMat.emissiveIntensity = 0.9;
    } else if (state === 'WINDUP') {
      this.bodyMat.emissive.set('#38bdf8');
      this.bodyMat.emissiveIntensity = 0.55;
    } else {
      this.bodyMat.emissive.set('#000000');
      this.bodyMat.emissiveIntensity = 0;
    }
  }
}
