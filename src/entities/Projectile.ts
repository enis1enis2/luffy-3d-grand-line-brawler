import * as THREE from 'three';
import { disposeObject3D } from '../systems/Dispose';

export type ProjectileKind = 'knife' | 'cannonball';

const tmpLookTarget = new THREE.Vector3();

export class Projectile {
  public readonly mesh: THREE.Group;
  public readonly kind: ProjectileKind;
  public readonly position = new THREE.Vector3();
  public readonly velocity = new THREE.Vector3();
  public readonly radius: number;
  public readonly damage: number;
  public reflected = false;
  /** Extra scale for the damage this projectile deals to the player. */
  public damageMult = 1;
  public alive = true;
  private life = 0;
  private readonly maxLife = 3.8;

  constructor(
    scene: THREE.Scene,
    origin: THREE.Vector3,
    velocity: THREE.Vector3,
    damage = 13,
    kind: ProjectileKind = 'knife',
  ) {
    this.kind = kind;
    this.damage = damage;
    this.radius = kind === 'cannonball' ? 0.48 : 0.34;
    this.position.copy(origin);
    this.velocity.copy(velocity);

    this.mesh = new THREE.Group();
    if (kind === 'cannonball') {
      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 12, 10),
        new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.75, roughness: 0.25 }),
      );
      ball.castShadow = true;
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.32, 0.06, 6, 12),
        new THREE.MeshBasicMaterial({ color: '#f97316' }),
      );
      this.mesh.add(ball, band);
    } else {
      const blade = new THREE.Mesh(
        new THREE.ConeGeometry(0.11, 0.62, 6),
        new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.75, roughness: 0.2 }),
      );
      blade.rotation.x = Math.PI / 2;
      blade.position.z = 0.22;

      const handle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 0.26, 8),
        new THREE.MeshStandardMaterial({ color: '#e11d48', roughness: 0.6 }),
      );
      handle.rotation.x = Math.PI / 2;
      handle.position.z = -0.18;

      this.mesh.add(blade, handle);
      this.mesh.lookAt(tmpLookTarget.copy(this.position).add(this.velocity));
    }

    this.mesh.position.copy(this.position);
    scene.add(this.mesh);
  }

  public reflect(): void {
    this.reflected = true;
    this.life = 0;
    this.velocity.x *= -1.45;
    this.velocity.z *= -1.45;
    this.velocity.y = Math.max(2.2, Math.abs(this.velocity.y) * 0.6);
    this.mesh.scale.setScalar(1.18);
    // Tint glow gold when reflected
    this.mesh.traverse((child) => {
      if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial) {
        child.material.emissive.set('#facc15');
        child.material.emissiveIntensity = 0.65;
      }
    });
  }

  public update(dt: number, floorY: number): boolean {
    if (!this.alive) return false;
    this.life += dt;
    this.velocity.y -= (this.kind === 'cannonball' ? 9.5 : 5.2) * dt;
    this.position.addScaledVector(this.velocity, dt);
    this.mesh.position.copy(this.position);
    this.mesh.rotation.z += dt * (this.kind === 'cannonball' ? 6 : 16);

    if (this.life >= this.maxLife || this.position.y < floorY + 0.05) {
      this.alive = false;
    }
    return this.alive;
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.mesh);
    disposeObject3D(this.mesh);
  }
}
