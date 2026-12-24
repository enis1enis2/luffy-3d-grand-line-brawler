import * as THREE from 'three';
import { disposeObject3D } from '../systems/Dispose';
import type { QualityLevel } from '../systems/Quality';

/**
 * Procedural ocean plane with animated vertex waves, shore foam, and a ship wake.
 */
export class OceanSurface {
  public readonly group = new THREE.Group();
  public readonly mesh: THREE.Mesh;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly wakeFoam: THREE.Mesh[] = [];
  private readonly shoreFoam: THREE.Mesh[] = [];
  private readonly basePositions: Float32Array;
  private readonly posAttr: THREE.BufferAttribute;
  private shader: { uniforms: Record<string, { value: unknown }> } | null = null;
  private readonly foamGeo = new THREE.SphereGeometry(1, 8, 6);
  private readonly quality: QualityLevel;
  private readonly skipNormals: boolean;
  private normalFrame = 0;

  constructor(scene: THREE.Scene, quality: QualityLevel = 'high') {
    this.quality = quality;
    this.skipNormals = quality === 'low';
    // Lower vertex grid on low quality to spare integrated Core i3 graphics.
    const grid = quality === 'low' ? 28 : 56;
    const geo = new THREE.PlaneGeometry(520, 520, grid, grid);
    geo.rotateX(-Math.PI / 2);
    this.basePositions = (geo.attributes.position.array as Float32Array).slice();
    this.posAttr = geo.attributes.position as THREE.BufferAttribute;
    void this.basePositions;
    void this.posAttr;
    this.material = new THREE.MeshStandardMaterial({
      color: '#0e7490',
      roughness: 0.22,
      metalness: 0.15,
    });
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.time = { value: 0 };
      shader.vertexShader = shader.vertexShader.replace(
        'void main() {',
        'uniform float time;\nvoid main() {',
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float _wave = sin(transformed.x * 0.075 + time * 1.15) * 0.34
                    + sin(transformed.z * 0.095 + time * 1.6) * 0.24
                    + sin((transformed.x + transformed.z) * 0.04 + time * 0.8) * 0.18;
         transformed.y += _wave;`,
      );
      this.shader = shader;
    };
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.position.y = 0;
    this.mesh.receiveShadow = true;
    this.group.add(this.mesh);

    const foamMat = new THREE.MeshBasicMaterial({
      color: '#f8fafc',
      transparent: true,
      opacity: 0.75,
    });
    const wakeCount = quality === 'high' ? 12 : quality === 'medium' ? 6 : 3;
    const shoreCount = quality === 'high' ? 28 : quality === 'medium' ? 14 : 6;
    for (let i = 0; i < wakeCount; i++) {
      const puff = new THREE.Mesh(this.foamGeo, foamMat.clone());
      puff.scale.set(1.7, 0.25, 1.1);
      puff.visible = false;
      this.wakeFoam.push(puff);
      this.group.add(puff);
    }
    for (let i = 0; i < shoreCount; i++) {
      const a = (i / shoreCount) * Math.PI * 2;
      const r = 44 + Math.sin(a * 5) * 1.6;
      const puff = new THREE.Mesh(this.foamGeo, foamMat.clone());
      puff.position.set(Math.cos(a) * r, 0.08, Math.sin(a) * r);
      puff.scale.set(2.6, 0.16, 1.3);
      puff.rotation.y = -a;
      this.shoreFoam.push(puff);
      this.group.add(puff);
    }

    scene.add(this.group);
  }

  public setThemeColors(oceanHex: string): void {
    this.material.color.set(oceanHex);
  }

  public update(
    time: number,
    shipPos: THREE.Vector3,
    shipHeading: number,
    speed: number,
    reduceMotion: boolean,
  ): void {
    if (!reduceMotion && this.quality !== 'low') {
      // Vertex displacement is now done in the vertex shader (see onBeforeCompile).
      // Only the time uniform needs updating here; no per-vertex CPU work.
      if (this.shader) {
        (this.shader.uniforms.time as { value: number }).value = time;
      }
      // Normals are recomputed for lighting only occasionally.
      // Low: never. Medium/High: every 4th frame.
      if (!this.skipNormals) {
        this.normalFrame = (this.normalFrame + 1) % 4;
        if (this.normalFrame === 0) {
          this.mesh.geometry.computeVertexNormals();
        }
      }
    }

    // Ship wake foam trailing behind the ship
    const dirX = Math.sin(shipHeading);
    const dirZ = Math.cos(shipHeading);
    const activeWake = Math.max(0, Math.min(1, speed / 8));
    this.wakeFoam.forEach((puff, i) => {
      puff.visible = activeWake > 0.05;
      if (!puff.visible) return;
      const spread = ((i % 2) * 2 - 1) * (0.6 + i * 0.09);
      const behind = 4.2 + i * 1.15;
      puff.position.set(
        shipPos.x - dirX * behind - dirZ * spread,
        0.18 + Math.sin(time * 3 + i) * 0.04,
        shipPos.z - dirZ * behind + dirX * spread,
      );
      const s = (1.0 + i * 0.09) * activeWake;
      puff.scale.set(s * 1.5, 0.22, s * 0.95);
      const mat = puff.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0.05, 0.72 * (1 - i / 14)) * activeWake;
    });

    // Shore foam breathing
    this.shoreFoam.forEach((puff, i) => {
      const w = 1 + Math.sin(time * 1.8 + i * 0.7) * 0.12;
      puff.scale.set(2.6 * w, 0.15, 1.3 * w);
    });
  }

  public dispose(): void {
    disposeObject3D(this.group);
  }
}
