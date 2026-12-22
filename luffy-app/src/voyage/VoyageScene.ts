import * as THREE from 'three';
import type { IslandTheme } from '../core/types';
import { disposeObject3D } from '../systems/Dispose';
import type { QualityLevel } from '../systems/Quality';
import { OceanSurface } from './OceanSurface';
import { ShipModel } from './ShipModel';

export type VoyageVisualPhase = 'teleport' | 'sailing' | 'arrival' | 'departure';

export interface VoyageDock {
  position: { x: number; y: number; z: number };
  shipStop: { x: number; y: number; z: number };
  shipHeading: number;
}

interface Palette {
  skyDay: string;
  skyDusk: string;
  fogDay: string;
  fogDusk: string;
  oceanDay: string;
  oceanDusk: string;
  ground: string;
  sand: string;
  landmark: string;
}

const PALETTES: Record<IslandTheme, Palette> = {
  dock: { skyDay: '#6ec6ff', skyDusk: '#fb923c', fogDay: '#9cd9ff', fogDusk: '#fdba74', oceanDay: '#1b9aaa', oceanDusk: '#7c2d12', ground: '#7cb342', sand: '#f4d58d', landmark: '#f1f5f9' },
  marine_base: { skyDay: '#93c5fd', skyDusk: '#f97316', fogDay: '#bfdbfe', fogDusk: '#fdba74', oceanDay: '#0369a1', oceanDusk: '#7f1d1d', ground: '#94a3b8', sand: '#cbd5e1', landmark: '#cbd5e1' },
  cove: { skyDay: '#0e7490', skyDusk: '#f59e0b', fogDay: '#155e75', fogDusk: '#fb923c', oceanDay: '#06b6d4', oceanDusk: '#0c4a6e', ground: '#155e75', sand: '#67e8f9', landmark: '#0e7490' },
  sky: { skyDay: '#e0f2fe', skyDusk: '#fde68a', fogDay: '#f0f9ff', fogDusk: '#fef3c7', oceanDay: '#f8fafc', oceanDusk: '#fcd34d', ground: '#fde68a', sand: '#fef3c7', landmark: '#fef3c7' },
  storm: { skyDay: '#312e81', skyDusk: '#4c1d95', fogDay: '#3730a3', fogDusk: '#5b21b6', oceanDay: '#1e3a5f', oceanDusk: '#1e1b4b', ground: '#3730a3', sand: '#4338ca', landmark: '#312e81' },
  final: { skyDay: '#7f1d1d', skyDusk: '#450a0a', fogDay: '#991b1b', fogDusk: '#7f1d1d', oceanDay: '#9a3412', oceanDusk: '#431407', ground: '#57534e', sand: '#78716c', landmark: '#44403c' },
};

function smooth(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

function easeOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

export class VoyageScene {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;
  private readonly ship = new ShipModel();
  private readonly ocean: OceanSurface;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly islandGroup = new THREE.Group();
  private readonly luffy = new THREE.Group();
  private readonly splash = new THREE.Group();
  private gangplank!: THREE.Mesh;
  private readonly gulls: THREE.Group[] = [];
  private readonly bowSpray = new THREE.Group();
  private readonly sunMesh: THREE.Mesh;
  private readonly palette: Palette;
  private readonly dock: VoyageDock;
  private readonly tmpColorA = new THREE.Color();
  private readonly tmpColorB = new THREE.Color();
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private readonly currentLook = new THREE.Vector3(0, 4, 0);
  private readonly deckOff = new THREE.Vector3(0, 2.1, 1.8);
  private readonly upAxis = new THREE.Vector3(0, 1, 0);
  private cameraInit = false;
  private time = 0;
  private readonly skyTarget = new THREE.Color();
  private readonly fogTarget = new THREE.Color();
  private readonly oceanTarget = new THREE.Color();
  private readonly quality: QualityLevel;

  constructor(theme: IslandTheme, dock: VoyageDock, quality: QualityLevel = 'high') {
    this.palette = PALETTES[theme] ?? PALETTES.dock;
    this.dock = dock;
    this.quality = quality;
    this.camera = new THREE.PerspectiveCamera(52, 1, 0.1, 650);
    this.scene.background = new THREE.Color(this.palette.skyDay);
    this.scene.fog = new THREE.Fog(this.palette.fogDay, 55, 260);

    this.hemiLight = new THREE.HemisphereLight('#fef3c7', '#0c4a6e', 0.9);
    this.scene.add(this.hemiLight);
    this.sunLight = new THREE.DirectionalLight('#ffd7a1', 1.8);
    this.sunLight.position.set(60, 34, 120);
    this.scene.add(this.sunLight);

    this.ocean = new OceanSurface(this.scene, quality);
    this.ocean.mesh.position.set(0, 0, 0);

    // Sun disc near the horizon (+Z so the departure sails toward the sunset)
    this.sunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(12, 20, 16),
      new THREE.MeshBasicMaterial({ color: '#fde68a', fog: false }),
    );
    this.sunMesh.position.set(70, 16, 178);
    this.scene.add(this.sunMesh);

    this.buildIsland();
    this.buildLuffy();
    this.buildArrivalProps();
    this.buildGulls();
    this.buildBowSpray();

    this.scene.add(this.ship.group);
    this.scene.add(this.luffy);
    this.updateVisuals(0.016, 'teleport', 0, false);
  }

  private buildIsland(): void {
    const groundMat = new THREE.MeshStandardMaterial({ color: this.palette.ground, roughness: 0.9 });
    const sandMat = new THREE.MeshStandardMaterial({ color: this.palette.sand, roughness: 0.9 });
    const waterMat = new THREE.MeshStandardMaterial({ color: this.palette.oceanDay, roughness: 0.2, metalness: 0.12 });

    // Shallow water shelf + sand ring + island top
    const shelf = new THREE.Mesh(new THREE.CylinderGeometry(52, 54, 0.4, 40), waterMat);
    shelf.position.y = -0.3;
    this.islandGroup.add(shelf);
    const sand = new THREE.Mesh(new THREE.CylinderGeometry(45, 48, 1.2, 40), sandMat);
    sand.position.y = -0.62;
    sand.receiveShadow = true;
    this.islandGroup.add(sand);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(42, 45, 1.8, 40), groundMat);
    top.position.y = -0.9;
    top.receiveShadow = true;
    this.islandGroup.add(top);

    // Palm trees
    const palmMat = new THREE.MeshStandardMaterial({ color: '#5c3a1e', roughness: 0.85 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#2f9e44', roughness: 0.8 });
    const spots: [number, number][] = [
      [-16, 30], [17, 29], [-30, 12], [31, 8], [-24, -8], [25, -6], [-12, -24], [14, -22], [0, 14],
    ];
    spots.forEach(([x, z], idx) => {
      const palm = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.4, 3.8, 6), palmMat);
      trunk.position.y = 1.9;
      trunk.rotation.z = 0.08 * (idx % 2 === 0 ? 1 : -1);
      palm.add(trunk);
      for (let i = 0; i < 5; i++) {
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.42, 2.4, 4), leafMat);
        const a = (i / 5) * Math.PI * 2;
        leaf.position.set(Math.cos(a) * 0.9, 3.9, Math.sin(a) * 0.9);
        leaf.rotation.z = Math.PI / 2;
        leaf.rotation.y = -a;
        palm.add(leaf);
      }
      palm.position.set(x, 0, z);
      palm.scale.setScalar(0.9 + (idx % 3) * 0.12);
      this.islandGroup.add(palm);
    });

    // Landmarks: lighthouse and ruin pillars matching the island identity
    const landmarkMat = new THREE.MeshStandardMaterial({ color: this.palette.landmark, roughness: 0.75 });
    const towerBase = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.3, 3.6, 12), landmarkMat);
    towerBase.position.set(-13, 1.8, 32);
    const towerTop = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.6, 4.2, 12), landmarkMat);
    towerTop.position.set(-13, 5.8, 32);
    const lamp = new THREE.Mesh(
      new THREE.CylinderGeometry(1.2, 1.2, 1.1, 12),
      new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#facc15', emissiveIntensity: 1.1 }),
    );
    lamp.position.set(-13, 8.4, 32);
    this.islandGroup.add(towerBase, towerTop, lamp);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.95, 3.8 + (i % 2) * 1.4, 0.95), landmarkMat);
      col.position.set(13 + Math.cos(a) * 3.2, 2.3, 31 + Math.sin(a) * 3.2);
      this.islandGroup.add(col);
    }

    // Distant boss silhouette (arch / dragon mast) at the north end
    const bossMat = new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.9 });
    const gateL = new THREE.Mesh(new THREE.BoxGeometry(1.6, 8, 1.6), bossMat);
    gateL.position.set(-5, 4, -31);
    const gateR = gateL.clone();
    gateR.position.x = 5;
    const arch = new THREE.Mesh(new THREE.BoxGeometry(13, 1.8, 1.6), bossMat);
    arch.position.set(0, 8.6, -31);
    this.islandGroup.add(gateL, gateR, arch);

    // Dock pier
    const pierMat = new THREE.MeshStandardMaterial({ color: '#8d5a2f', roughness: 0.85 });
    const pier = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.32, 12), pierMat);
    pier.position.set(this.dock.position.x, this.dock.position.y + 0.18, this.dock.position.z + 1.5);
    this.islandGroup.add(pier);
    for (const px of [-2.4, 2.4]) {
      for (const pz of [this.dock.position.z + 7.0, this.dock.position.z - 3.6]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 2.6, 8), pierMat);
        post.position.set(this.dock.position.x + px, this.dock.position.y - 0.8, pz);
        this.islandGroup.add(post);
      }
    }

    this.scene.add(this.islandGroup);
  }

  private buildLuffy(): void {
    const skin = new THREE.MeshStandardMaterial({ color: '#f3c397', roughness: 0.65 });
    const vest = new THREE.MeshStandardMaterial({ color: '#e63946', roughness: 0.55 });
    const straw = new THREE.MeshStandardMaterial({ color: '#f4d35e', roughness: 0.72 });
    const shorts = new THREE.MeshStandardMaterial({ color: '#2b59c3', roughness: 0.65 });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.42, 6, 10), vest);
    torso.position.y = 1.0;
    const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.5, 10), shorts);
    legs.position.y = 0.42;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), skin);
    head.position.y = 1.58;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.57, 0.06, 18), straw);
    brim.position.y = 1.8;
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), straw);
    crown.position.y = 1.78;
    this.luffy.add(torso, legs, head, brim, crown);
    this.luffy.scale.setScalar(1.05);
  }

  private buildArrivalProps(): void {
    const foamMat = new THREE.MeshBasicMaterial({ color: '#f8fafc', transparent: true, opacity: 0.85 });
    for (let i = 0; i < 8; i++) {
      const foam = new THREE.Mesh(new THREE.SphereGeometry(0.8, 8, 6), foamMat.clone());
      const a = (i / 8) * Math.PI * 2;
      foam.scale.set(1.3, 0.55, 1.3);
      foam.userData.baseAngle = a;
      this.splash.add(foam);
    }
    this.splash.visible = false;
    this.scene.add(this.splash);

    const woodMat = new THREE.MeshStandardMaterial({ color: '#a16a35', roughness: 0.85 });
    this.gangplank = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.14, 7.4), woodMat);
    this.gangplank.position.set(this.dock.shipStop.x, 1.25, (this.dock.shipStop.z + this.dock.position.z) * 0.5 + 1);
    this.gangplank.rotation.x = 0.12;
    this.gangplank.visible = false;
    this.scene.add(this.gangplank);
  }

  /** Foam puffs at the bow while the ship moves. */
  private buildBowSpray(): void {
    const mat = new THREE.MeshBasicMaterial({ color: '#f8fafc', transparent: true, opacity: 0.8 });
    for (let i = 0; i < 6; i++) {
      const foam = new THREE.Mesh(new THREE.SphereGeometry(0.32, 6, 5), mat.clone());
      this.bowSpray.add(foam);
    }
    this.bowSpray.visible = false;
    const sprayCount = this.quality === 'high' ? 6 : this.quality === 'medium' ? 4 : 2;
    this.bowSpray.children.forEach((child, i) => {
      child.visible = i < sprayCount;
    });
    this.scene.add(this.bowSpray);
  }

  private buildGulls(): void {
    const gullMat = new THREE.MeshBasicMaterial({ color: '#f8fafc', side: THREE.DoubleSide });
    const gullCount = this.quality === 'high' ? 7 : this.quality === 'medium' ? 5 : 3;
    for (let i = 0; i < gullCount; i++) {
      const gull = new THREE.Group();
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.07, 0.4), gullMat);
      wingL.position.x = -0.75;
      const wingR = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.07, 0.4), gullMat);
      wingR.position.x = 0.75;
      gull.add(wingL, wingR);
      gull.userData.wingL = wingL;
      gull.userData.wingR = wingR;
      gull.userData.phase = i * 0.9;
      gull.userData.radius = 18 + (i % 4) * 5;
      gull.userData.height = 12 + (i % 3) * 3.2;
      this.gulls.push(gull);
      this.scene.add(gull);
    }
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public update(dt: number, phase: VoyageVisualPhase, t: number, reduceMotion: boolean): void {
    this.time += dt;
    this.updateVisuals(dt, phase, t, reduceMotion);
  }

  private updateVisuals(dt: number, phase: VoyageVisualPhase, rawT: number, reduceMotion: boolean): void {
    const t = Math.max(0, Math.min(1, rawT));
    const shipPos = this.ship.group.position;
    const approachZ = this.dock.shipStop.z + 26;
    const startZ = this.dock.shipStop.z + 95;
    let heading = Math.PI;
    let speed = 6;
    let dusk = 0.25;
    let luffyOnShip = true;
    let luffyJumpT = -1;

    if (phase === 'teleport') {
      shipPos.set(this.dock.shipStop.x + 10, 0, startZ);
      heading = Math.PI + 0.15;
      speed = 5;
      this.splash.visible = false;
      this.gangplank.visible = false;
    } else if (phase === 'sailing') {
      const p = smooth(t);
      shipPos.set(
        this.dock.shipStop.x + 10 * (1 - p),
        0,
        startZ + (approachZ - startZ) * p,
      );
      heading = Math.PI + Math.sin(t * 6) * 0.05;
      speed = 8;
      dusk = 0.25 + t * 0.22;
      this.splash.visible = false;
      this.gangplank.visible = false;
    } else if (phase === 'arrival') {
      // Ease-out deceleration to dock.shipStop
      const p = easeOutCubic(t);
      shipPos.set(this.dock.shipStop.x, 0, approachZ + (this.dock.shipStop.z - approachZ) * p);
      heading = Math.PI;
      speed = Math.max(0, 7.5 * (1 - t));
      dusk = 0.55 + t * 0.12;
      const slowing = t > 0.72;
      this.splash.visible = slowing;
      if (slowing) {
        const ring = Math.min(1, (t - 0.72) / 0.2);
        this.splash.position.set(this.dock.shipStop.x + 2.4, 0.25, this.dock.shipStop.z - 3.0);
        this.splash.children.forEach((child, i) => {
          const a = (i / this.splash.children.length) * Math.PI * 2 + ring * 0.6;
          const r = 0.8 + ring * 2.7;
          child.position.set(Math.cos(a) * r, ring * 0.6, Math.sin(a) * r);
          child.scale.setScalar((1.2 - ring * 0.5) * (0.8 + (i % 2) * 0.25));
        });
      }
      this.gangplank.visible = t > 0.8;
      if (t >= 0.5 && t < 0.84) {
        luffyOnShip = false;
        luffyJumpT = (t - 0.5) / 0.34;
      } else if (t >= 0.84) {
        luffyOnShip = false;
        luffyJumpT = 1;
      }
    } else {
      // departure: turn from dock toward the open sea (+Z) and sunset
      const p = t * t * (3 - 2 * t);
      const travel = p * 135;
      shipPos.set(
        this.dock.shipStop.x + Math.sin(t * Math.PI) * 10,
        0,
        this.dock.shipStop.z + travel,
      );
      heading = Math.PI * (1 - smooth(Math.min(1, t * 3.2)));
      speed = 8;
      dusk = 0.8 + t * 0.2;
      this.splash.visible = false;
      this.gangplank.visible = false;
    }

    this.ship.group.rotation.y = heading;
    this.ship.animate(this.time, 1, reduceMotion);

    // Bow spray while the hull is moving
    this.bowSpray.visible = speed > 0.5;
    if (this.bowSpray.visible) {
      const fwdX = Math.sin(heading);
      const fwdZ = Math.cos(heading);
      this.bowSpray.position.set(shipPos.x + fwdX * 5.4, 0.75, shipPos.z + fwdZ * 5.4);
      this.bowSpray.rotation.y = heading;
      this.bowSpray.children.forEach((child, i) => {
        const f = (this.time * 3 + i * 0.17) % 1;
        const side = (i % 2 === 0 ? 1 : -1) * (1.1 + f * 2.0);
        child.position.set(side, Math.sin(f * Math.PI) * 0.55, -f * 2.2);
        child.scale.setScalar((1 - f) * (0.9 + (i % 3) * 0.2));
      });
    }

    // Luffy placement
    this.luffy.visible = phase !== 'teleport';
    const deckOff = this.deckOff.set(0, 2.1, 1.8).applyAxisAngle(this.upAxis, heading);
    if (luffyOnShip) {
      this.luffy.position.set(shipPos.x + deckOff.x, deckOff.y, shipPos.z + deckOff.z);
      this.luffy.rotation.y = heading;
    } else if (luffyJumpT >= 0) {
      const fromX = shipPos.x + deckOff.x;
      const fromZ = shipPos.z + deckOff.z;
      const toX = this.dock.position.x;
      const toZ = this.dock.position.z - 1.2;
      const jt = Math.min(1, luffyJumpT);
      const arc = Math.sin(jt * Math.PI) * 3.4;
      this.luffy.position.set(
        fromX + (toX - fromX) * jt,
        1.4 + arc + Math.sin(this.time * 12) * 0.05,
        fromZ + (toZ - fromZ) * jt,
      );
      this.luffy.rotation.y = Math.PI;
      this.luffy.rotation.x = -jt * Math.PI * 2;
    }

    // World colors shift toward dusk
    this.tmpColorA.set(this.palette.skyDay);
    this.tmpColorB.set(this.palette.skyDusk);
    this.skyTarget.copy(this.tmpColorA).lerp(this.tmpColorB, Math.min(1, dusk));
    (this.scene.background as THREE.Color).lerp(this.skyTarget, 1 - Math.exp(-2 * dt));

    this.tmpColorA.set(this.palette.fogDay);
    this.tmpColorB.set(this.palette.fogDusk);
    this.fogTarget.copy(this.tmpColorA).lerp(this.tmpColorB, Math.min(1, dusk));
    (this.scene.fog as THREE.Fog).color.lerp(this.fogTarget, 1 - Math.exp(-2 * dt));

    this.tmpColorA.set(this.palette.oceanDay);
    this.tmpColorB.set(this.palette.oceanDusk);
    this.oceanTarget.copy(this.tmpColorA).lerp(this.tmpColorB, Math.min(1, dusk));
    this.ocean.setThemeColors(`#${this.oceanTarget.getHexString()}`);

    this.sunLight.intensity = 1.9 - dusk * 0.7;
    this.sunLight.color.set(dusk > 0.6 ? '#fdba74' : '#ffd7a1');
    this.sunMesh.position.y = 18 - dusk * 6;
    const sunMat = this.sunMesh.material as THREE.MeshBasicMaterial;
    sunMat.color.set(dusk > 0.65 ? '#fb923c' : '#fde68a');

    // Ocean & foam
    this.ocean.update(this.time, shipPos, heading, speed, reduceMotion);

    // Seagulls circle above the ship / island
    this.gulls.forEach((gull, i) => {
      const phase0 = gull.userData.phase as number;
      const radius = gull.userData.radius as number;
      const height = gull.userData.height as number;
      const a = this.time * 0.32 + phase0;
      gull.position.set(
        Math.cos(a) * radius + Math.sin(phase0) * 6,
        height + Math.sin(this.time * 0.9 + i) * 1.2,
        Math.sin(a) * radius + shipPos.z * 0.35 + 10,
      );
      gull.rotation.y = -a;
      const flap = reduceMotion ? 0.15 : Math.sin(this.time * 9 + i * 1.3) * 0.55;
      (gull.userData.wingL as THREE.Mesh).rotation.z = flap;
      (gull.userData.wingR as THREE.Mesh).rotation.z = -flap;
    });

    // Camera choreography
    if (phase === 'sailing') {
      const a = -0.85 + t * 1.65;
      this.desiredPos.set(
        shipPos.x + Math.sin(a) * 19,
        8.5 + Math.sin(t * Math.PI) * 2.2,
        shipPos.z + Math.cos(a) * 17 + 5,
      );
      this.desiredLook.set(shipPos.x, 4.2, shipPos.z - 2);
    } else if (phase === 'arrival') {
      const e = smooth(t);
      this.desiredPos.set(
        shipPos.x + 13 * (1 - e),
        7 + e * 12,
        shipPos.z + 12 + e * 13,
      );
      this.desiredLook.set(
        THREE.MathUtils.lerp(shipPos.x, this.dock.position.x, e * 0.6),
        THREE.MathUtils.lerp(4, 2.0, e),
        THREE.MathUtils.lerp(shipPos.z - 3, this.dock.position.z - 8, e * 0.8),
      );
    } else if (phase === 'departure') {
      const e = smooth(t);
      this.desiredPos.set(
        shipPos.x + 14 + e * 18,
        7 + e * 12,
        shipPos.z - 8 - e * 30,
      );
      this.desiredLook.set(shipPos.x, 4.5, shipPos.z + 8 + e * 25);
    } else {
      // teleport: scenic side view near the start point
      this.desiredPos.set(shipPos.x + 16, 8, shipPos.z + 20);
      this.desiredLook.set(shipPos.x, 4.5, shipPos.z - 4);
    }

    if (!this.cameraInit) {
      this.camera.position.copy(this.desiredPos);
      this.currentLook.copy(this.desiredLook);
      this.cameraInit = true;
    } else {
      const k = reduceMotion ? 1 : 1 - Math.exp(-2.6 * dt);
      this.camera.position.lerp(this.desiredPos, k);
      this.currentLook.lerp(this.desiredLook, k);
    }
    this.camera.lookAt(this.currentLook);
  }

  public dispose(): void {
    this.ocean.dispose();
    this.ship.dispose();
    disposeObject3D(this.sunMesh);
    disposeObject3D(this.islandGroup);
    disposeObject3D(this.luffy);
    disposeObject3D(this.splash);
    disposeObject3D(this.gangplank);
    disposeObject3D(this.bowSpray);
    this.gulls.forEach((g) => disposeObject3D(g));
  }
}
