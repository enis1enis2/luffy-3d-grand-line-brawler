import * as THREE from 'three';
import { disposeObject3D } from '../systems/Dispose';

export type MeatKind = 'small' | 'big';

export class MeatPickup {
  public readonly mesh = new THREE.Group();
  public readonly position = new THREE.Vector3();
  public readonly radius: number;
  public readonly healAmount: number;
  public readonly kind: MeatKind;
  public alive = true;
  private age = 0;

  constructor(scene: THREE.Scene, origin: THREE.Vector3, kind: MeatKind = 'small') {
    this.kind = kind;
    this.healAmount = kind === 'big' ? 35 : 15;
    this.radius = kind === 'big' ? 0.8 : 0.55;
    this.position.set(origin.x, origin.y + 0.65, origin.z);
    this.mesh.position.copy(this.position);

    const meatMat = new THREE.MeshStandardMaterial({
      color: kind === 'big' ? '#c2410c' : '#d9534f',
      emissive: kind === 'big' ? '#9a3412' : '#7f1d1d',
      emissiveIntensity: 0.25,
      roughness: 0.45,
    });
    const boneMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.65 });

    const scale = kind === 'big' ? 1.35 : 0.82;
    const roast = new THREE.Mesh(new THREE.SphereGeometry(0.32 * scale, 12, 10), meatMat);
    roast.scale.set(1.25, 0.9, 0.9);
    roast.castShadow = true;

    if (kind === 'big') {
      // Big meat: two stacked roasts on a thick bone
      const roast2 = roast.clone();
      roast2.position.set(0, 0.18, 0.06);
      roast2.scale.set(1.1, 0.8, 0.85);
      this.mesh.add(roast2);
    }

    const boneLen = kind === 'big' ? 1.15 : 0.75;
    const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * scale, 0.08 * scale, boneLen, 8), boneMat);
    bone.rotation.z = Math.PI / 2;

    const knobL = new THREE.Mesh(new THREE.SphereGeometry(0.11 * scale, 8, 8), boneMat);
    knobL.position.set(-boneLen * 0.52, 0, 0);
    const knobR = knobL.clone();
    knobR.position.x = boneLen * 0.52;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(this.radius * 0.55, this.radius * 0.8, 18),
      new THREE.MeshBasicMaterial({
        color: kind === 'big' ? '#fb923c' : '#fde047',
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.58;

    this.mesh.add(roast, bone, knobL, knobR, ring);
    scene.add(this.mesh);
  }

  public update(dt: number): boolean {
    if (!this.alive) return false;
    this.age += dt;
    this.mesh.position.y = this.position.y + Math.sin(this.age * 4) * 0.14;
    this.mesh.rotation.y += dt * (this.kind === 'big' ? 1.6 : 2.1);
    if (this.age > 16) {
      this.alive = false;
    }
    return this.alive;
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.mesh);
    disposeObject3D(this.mesh);
  }
}
