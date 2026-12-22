import * as THREE from 'three';
import { disposeObject3D } from './Dispose';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scaleStart: number;
  gravity: number;
}

export class ParticleSystem {
  private readonly group = new THREE.Group();
  private readonly particles: Particle[] = [];
  private readonly pool: THREE.Mesh[] = [];
  private readonly sphereGeo = new THREE.SphereGeometry(0.16, 7, 7);
  private readonly maxParticles = 96;
  private qualityScale = 1;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  public setQuality(scale: number): void {
    this.qualityScale = Math.max(0.1, Math.min(1, scale));
  }

  public getQualityScale(): number {
    return this.qualityScale;
  }

  public getActiveCount(): number {
    return this.particles.length;
  }

  /** Return active particles to the pool. Used by tests between quality samples. */
  public clearActive(): void {
    for (const p of this.particles) {
      p.mesh.visible = false;
      this.pool.push(p.mesh);
    }
    this.particles.length = 0;
  }

  public spawnBurst(
    origin: THREE.Vector3,
    count: number,
    colorHex: string,
    speed = 5,
    scale = 1,
    gravity = 12,
  ): void {
    const color = new THREE.Color(colorHex);
    const wanted = count > 0 ? Math.max(1, Math.round(count * this.qualityScale)) : 0;
    for (let i = 0; i < wanted; i++) {
      if (this.particles.length >= this.maxParticles) break;

      const mesh = this.acquireMesh(color);
      mesh.position.copy(origin);
      mesh.scale.setScalar(scale);
      mesh.visible = true;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.65;
      const s = speed * (0.45 + Math.random() * 0.75);

      const vel = new THREE.Vector3(
        Math.cos(theta) * Math.sin(phi) * s,
        Math.cos(phi) * s * 0.9 + 1.5,
        Math.sin(theta) * Math.sin(phi) * s,
      );

      this.particles.push({
        mesh,
        vel,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.28,
        scaleStart: scale,
        gravity,
      });
    }
  }

  public update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.mesh.visible = false;
        this.pool.push(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }

      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      const t = p.life / p.maxLife;
      const s = Math.max(0.01, p.scaleStart * (1 - t));
      p.mesh.scale.setScalar(s);
    }
  }

  public dispose(): void {
    disposeObject3D(this.group);
    this.group.clear();
    this.particles.length = 0;
    this.pool.length = 0;
  }

  private acquireMesh(color: THREE.Color): THREE.Mesh {
    const reused = this.pool.pop();
    if (reused) {
      const mat = reused.material as THREE.MeshBasicMaterial;
      mat.color.copy(color);
      return reused;
    }
    const mat = new THREE.MeshBasicMaterial({ color: color.clone() });
    const mesh = new THREE.Mesh(this.sphereGeo, mat);
    this.group.add(mesh);
    return mesh;
  }
}
