import * as THREE from 'three';
import { disposeObject3D } from '../systems/Dispose';

/**
 * Stylized wooden pirate ship with a straw-hat emblem, billowing sails, flag,
 * and a figurehead. All procedural, zero external assets.
 */
export class ShipModel {
  public readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly sailMesh: THREE.Mesh;
  private readonly flagMesh: THREE.Mesh;
  private readonly sailBase: Float32Array;
  private readonly flagBase: Float32Array;
  private readonly figurehead = new THREE.Group();

  constructor() {
    this.group.add(this.body);

    const hullMat = new THREE.MeshStandardMaterial({ color: '#7a4a21', roughness: 0.75 });
    const deckMat = new THREE.MeshStandardMaterial({ color: '#c88f53', roughness: 0.82 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#f4d35e', roughness: 0.55, metalness: 0.25 });
    const mastMat = new THREE.MeshStandardMaterial({ color: '#5c3a1e', roughness: 0.8 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#3f2410', roughness: 0.85 });

    // Hull
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.7, 8.2), hullMat);
    hull.position.y = 0.8;
    hull.castShadow = true;
    this.body.add(hull);

    const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.2, 7.2), darkMat);
    lowerHull.position.y = -0.2;
    this.body.add(lowerHull);

    // Bow (points +Z in local space)
    const bow = new THREE.Mesh(new THREE.ConeGeometry(1.7, 3.4, 4), hullMat);
    bow.rotation.x = Math.PI / 2;
    bow.rotation.z = Math.PI / 4;
    bow.scale.set(1.05, 1, 0.55);
    bow.position.set(0, 0.95, 5.4);
    bow.castShadow = true;
    this.body.add(bow);

    // Deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.2, 7.9), deckMat);
    deck.position.y = 1.72;
    deck.receiveShadow = true;
    this.body.add(deck);

    // Stern castle
    const stern = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.3, 2.0), hullMat);
    stern.position.set(0, 2.35, -3.5);
    stern.castShadow = true;
    this.body.add(stern);
    const sternTrim = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.16, 2.15), trimMat);
    sternTrim.position.set(0, 3.02, -3.5);
    this.body.add(sternTrim);

    // Mast + yard
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 8.6, 10), mastMat);
    mast.position.set(0, 5.8, 0.5);
    mast.castShadow = true;
    this.body.add(mast);

    const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 5.4, 8), mastMat);
    yard.rotation.z = Math.PI / 2;
    yard.position.set(0, 8.6, 0.5);
    this.body.add(yard);

    // Sail with straw-hat emblem
    const sailGeo = new THREE.PlaneGeometry(4.9, 4.6, 8, 8);
    this.sailBase = (sailGeo.attributes.position.array as Float32Array).slice();
    const sailTex = createSailTexture();
    const sailMat = new THREE.MeshStandardMaterial({
      map: sailTex,
      color: '#fff7e6',
      roughness: 0.9,
      side: THREE.DoubleSide,
    });
    this.sailMesh = new THREE.Mesh(sailGeo, sailMat);
    this.sailMesh.position.set(0, 6.25, 0.62);
    this.sailMesh.castShadow = true;
    this.body.add(this.sailMesh);

    // Pirate flag
    const flagGeo = new THREE.PlaneGeometry(1.9, 1.15, 6, 2);
    this.flagBase = (flagGeo.attributes.position.array as Float32Array).slice();
    const flagMat = new THREE.MeshStandardMaterial({
      map: createFlagTexture(),
      roughness: 0.85,
      side: THREE.DoubleSide,
    });
    this.flagMesh = new THREE.Mesh(flagGeo, flagMat);
    this.flagMesh.position.set(1.02, 9.65, 0.35);
    this.body.add(this.flagMesh);

    // Small flag pole on top of mast
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 6), mastMat);
    pole.position.set(0, 10.0, 0.5);
    this.body.add(pole);

    // Figurehead: straw-hat guardian at the bow
    const figBody = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), trimMat);
    figBody.scale.set(1, 1.1, 0.9);
    const figBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.64, 0.08, 16), trimMat);
    figBrim.position.y = 0.38;
    const figBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.05, 6, 14),
      new THREE.MeshStandardMaterial({ color: '#d62828', roughness: 0.6 }),
    );
    figBand.rotation.x = Math.PI / 2;
    figBand.position.y = 0.4;
    this.figurehead.add(figBody, figBrim, figBand);
    this.figurehead.position.set(0, 2.35, 6.2);
    this.body.add(this.figurehead);

    // Railing posts
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.55, 6), deckMat);
        post.position.set(side * 1.45, 2.08, -2.8 + i * 1.15);
        this.body.add(post);
      }
    }

    this.body.position.y = 0;
  }

  private sailFrame = 0;

  public animate(time: number, speedFactor: number, reduceMotion: boolean): void {
    if (!reduceMotion) {
      this.body.position.y = Math.sin(time * 1.25) * 0.2 * speedFactor;
      this.body.rotation.z = Math.sin(time * 0.85) * 0.035 * speedFactor;
      this.body.rotation.x = Math.sin(time * 1.05 + 0.5) * 0.022 * speedFactor;

      // Billowing sail — update vertex buffers every 2nd frame to halve CPU cost.
      this.sailFrame = (this.sailFrame + 1) % 2;
      if (this.sailFrame === 0) {
        const sailPos = this.sailMesh.geometry.attributes.position as THREE.BufferAttribute;
        const sw = 4.9;
        for (let i = 0; i < sailPos.count; i++) {
          const x = this.sailBase[i * 3];
          const y = this.sailBase[i * 3 + 1];
          const edge = 1 - Math.abs(x) / (sw * 0.5);
          const bulge = Math.sin(((x + sw * 0.5) / sw) * Math.PI) * 0.62 * Math.max(0.15, edge);
          sailPos.setZ(i, bulge + Math.sin(time * 2.4 + x * 1.4 + y * 0.7) * 0.12);
        }
        sailPos.needsUpdate = true;

        // Flag flutter
        const flagPos = this.flagMesh.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < flagPos.count; i++) {
          const x = this.flagBase[i * 3];
          flagPos.setZ(i, Math.sin(time * 6 + x * 3.2) * 0.16 * (0.4 + (x + 0.95) / 1.9));
        }
        flagPos.needsUpdate = true;
      }

      this.figurehead.position.y = 2.35 + Math.sin(time * 1.6) * 0.08;
    }
  }

  public dispose(): void {
    disposeObject3D(this.group);
  }
}

function createSailTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff7e6';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(122, 74, 33, 0.25)';
  ctx.lineWidth = 3;
  for (let y = 32; y < 256; y += 44) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  drawStrawHatEmblem(ctx, 128, 128, 62, '#f4d35e', '#d62828');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFlagTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = '#7f1d1d';
  ctx.fillRect(0, 0, 256, 18);
  ctx.fillRect(0, 142, 256, 18);
  drawStrawHatEmblem(ctx, 128, 82, 48, '#fde047', '#dc2626');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawStrawHatEmblem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  straw: string,
  band: string,
): void {
  ctx.fillStyle = straw;
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.25, r, r * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, cy - r * 0.15, r * 0.52, r * 0.5, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = band;
  ctx.fillRect(cx - r * 0.5, cy - r * 0.05, r, r * 0.16);
  ctx.strokeStyle = 'rgba(120, 53, 15, 0.45)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.25, r * 0.94, r * 0.34, 0, 0, Math.PI * 2);
  ctx.stroke();
}
