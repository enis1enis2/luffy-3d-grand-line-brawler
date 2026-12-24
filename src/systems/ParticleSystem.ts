import * as THREE from 'three';
import { disposeObject3D } from './Dispose';

interface Particle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scaleStart: number;
  gravity: number;
  color: THREE.Color;
}

export class ParticleSystem {
  private readonly group = new THREE.Group();
  private readonly particles: Particle[] = [];
  private readonly particlePool: Particle[] = [];
  private readonly sphereGeo = new THREE.SphereGeometry(0.16, 7, 7);
  private readonly maxParticles = 96;
  private qualityScale = 1;
  private readonly instMesh: THREE.InstancedMesh;
  private readonly tmpMatrix = new THREE.Matrix4();
  private readonly tmpScale = new THREE.Vector3();
  private readonly identityQuat = new THREE.Quaternion();

  constructor(scene: THREE.Scene) {
    const material = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.instMesh = new THREE.InstancedMesh(this.sphereGeo, material, this.maxParticles);
    this.instMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Initialize per-instance buffers so instanceColor/instanceMatrix are never null.
    this.instMesh.setColorAt(0, new THREE.Color(0xffffff));
    this.instMesh.setMatrixAt(0, new THREE.Matrix4());
    this.instMesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.instMesh.count = 0;
    this.group.add(this.instMesh);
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
    for (const p of this.particles) this.particlePool.push(p);
    this.particles.length = 0;
    this.instMesh.count = 0;
    this.instMesh.instanceMatrix.needsUpdate = true;
    this.instMesh.instanceColor!.needsUpdate = true;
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

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.65;
      const s = speed * (0.45 + Math.random() * 0.75);

      const pooled = this.particlePool.pop();
      const p: Particle = pooled ?? {
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0,
        scaleStart: scale,
        gravity,
        color: color,
      };
      p.pos.copy(origin);
      p.vel.set(
        Math.cos(theta) * Math.sin(phi) * s,
        Math.cos(phi) * s * 0.9 + 1.5,
        Math.sin(theta) * Math.sin(phi) * s,
      );
      p.life = 0;
      p.maxLife = 0.28 + Math.random() * 0.28;
      p.scaleStart = scale;
      p.gravity = gravity;
      p.color = color;

      this.particles.push(p);
    }
    this.commitInstances();
  }

  public update(dt: number): void {
    let dirty = false;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particlePool.push(p);
        const last = this.particles[this.particles.length - 1];
        if (i !== this.particles.length - 1) {
          this.particles[i] = last;
        }
        this.particles.pop();
        dirty = true;
        continue;
      }

      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      dirty = true;
    }
    if (dirty) this.commitInstances();
  }

  /** Write all live particles into the InstancedMesh attribute buffers (one draw call). */
  private commitInstances(): void {
    const instMesh = this.instMesh;
    instMesh.count = this.particles.length;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const t = p.life / p.maxLife;
      const s = Math.max(0.01, p.scaleStart * (1 - t));
      this.tmpMatrix.compose(p.pos, this.identityQuat, this.tmpScale.set(s, s, s));
      instMesh.setMatrixAt(i, this.tmpMatrix);
      instMesh.setColorAt(i, p.color);
    }
    instMesh.instanceMatrix.needsUpdate = true;
    instMesh.instanceColor!.needsUpdate = true;
  }

  public dispose(): void {
    disposeObject3D(this.group);
    this.group.clear();
    this.particles.length = 0;
    this.particlePool.length = 0;
  }
}
