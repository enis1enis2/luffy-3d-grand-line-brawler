import * as THREE from 'three';

export class RemotePlayer {
  root: THREE.Group;
  mesh: THREE.Mesh;
  nameTag?: THREE.Sprite;
  id: string;
  name: string;
  target = new THREE.Vector3();
  targetRot = 0;
  hp = 100;

  constructor(id: string, name: string, scene: THREE.Scene) {
    this.id = id;
    this.name = name;
    this.root = new THREE.Group();
    const geo = new THREE.CapsuleGeometry(0.4, 1.2, 4, 8);
    const mat = new THREE.MeshStandardMaterial({ color: 0x38bdf8 });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.y = 0.8;
    this.root.add(this.mesh);
    scene.add(this.root);
    this.target.copy(this.root.position);
  }

  applyState(x: number, y: number, z: number, rot: number, hp: number) {
    this.target.set(x, y, z);
    this.targetRot = rot;
    this.hp = hp;
  }

  update(dt: number) {
    this.root.position.lerp(this.target, Math.min(1, dt * 12));
    this.root.rotation.y += (this.targetRot - this.root.rotation.y) * Math.min(1, dt * 12);
  }

  dispose(scene: THREE.Scene) {
    scene.remove(this.root);
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
