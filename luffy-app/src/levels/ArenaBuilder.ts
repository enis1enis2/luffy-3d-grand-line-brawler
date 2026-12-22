import * as THREE from 'three';
import type { LevelData, ObstacleDef } from '../core/types';
import { disposeObject3D } from '../systems/Dispose';

export interface ArenaBuildResult {
  group: THREE.Group;
  obstacles: ObstacleDef[];
  waterMesh: THREE.Mesh;
  gateObstacle: ObstacleDef | null;
  setGateLocked: (locked: boolean) => void;
  updateShadow: (playerPos: THREE.Vector3) => void;
  dispose: () => void;
}

let lightingInitialized = false;
let sunLight: THREE.DirectionalLight | null = null;
const shadowTarget = new THREE.Object3D();

/** Apply shadow quality to the shared arena sun light. */
export function setArenaShadowQuality(enabled: boolean, mapSize: number): void {
  if (!sunLight) return;
  sunLight.castShadow = enabled;
  if (enabled && mapSize > 0 && sunLight.shadow.mapSize.x !== mapSize) {
    sunLight.shadow.mapSize.set(mapSize, mapSize);
    if (sunLight.shadow.map) {
      sunLight.shadow.map.dispose();
      sunLight.shadow.map = null;
    }
  }
}

export function getArenaShadowQuality(): { enabled: boolean; mapSize: number } {
  return {
    enabled: Boolean(sunLight?.castShadow),
    mapSize: sunLight?.shadow.mapSize.x ?? 0,
  };
}

/** Deterministic coastline seed per island. */
export function coastSeed(level: LevelData): number {
  const theme = level.theme ?? 'dock';
  let sum = 0;
  for (let i = 0; i < theme.length; i++) sum += theme.charCodeAt(i) * (i + 1);
  return sum * 0.017;
}

// DECISION: procedural coastline sits around radius 42 (+/-3.5) inside the 100x100 square so camps and boss stay on land; dock corridor stays walkable to z=50.
/** Irregular coastline radius for a given angle. */
export function coastRadiusAt(angle: number, seed: number): number {
  return 42 + Math.sin(angle * 3 + seed) * 2.3 + Math.sin(angle * 5 + seed * 1.7) * 1.3;
}

/**
 * True when (x,z) is walkable land. Cove islands are all water for the sea hazard;
 * their safe ground comes from walkable platform obstacles.
 */
export function isLandAt(x: number, z: number, level: LevelData): boolean {
  if (level.hazard === 'water') return false;
  // Dock safety corridor toward the ship stop
  if (Math.abs(x) <= 4 && z >= 38) return true;
  const r = Math.hypot(x, z);
  const a = Math.atan2(z, x);
  return r <= coastRadiusAt(a, coastSeed(level));
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildArena(scene: THREE.Scene, level: LevelData): ArenaBuildResult {
  const theme = level.theme ?? 'dock';
  const isMarine = theme === 'marine_base';
  const isCove = theme === 'cove';
  const isSky = theme === 'sky';
  const isStorm = theme === 'storm';
  const isFinal = theme === 'final';
  const size = level.size ?? level.arenaRadius * 2;
  const seed = coastSeed(level);
  const floorY = level.floorY;

  const group = new THREE.Group();

  // If the previous scene was cleared (e.g. Game.dispose + remount), reset the
  // module-level light references so new lights are created for the new scene.
  if (sunLight && !scene.children.includes(sunLight)) {
    lightingInitialized = false;
    sunLight = null;
  }

  // Theme sky & fog (range scaled for the 100x100 islands)
  const skyColor = isFinal
    ? '#450a0a'
    : isStorm
      ? '#1e1b4b'
      : isSky
        ? '#e0f2fe'
        : isCove
          ? '#0e7490'
          : isMarine
            ? '#93c5fd'
            : '#6ec6ff';
  const fogColor = isFinal
    ? '#7f1d1d'
    : isStorm
      ? '#312e81'
      : isSky
        ? '#f0f9ff'
        : isCove
          ? '#155e75'
          : isMarine
            ? '#bfdbfe'
            : '#9cd9ff';

  scene.background = new THREE.Color(skyColor);
  scene.fog = new THREE.Fog(fogColor, 72, 245);

  if (!lightingInitialized) {
    lightingInitialized = true;
    const hemi = new THREE.HemisphereLight('#e8f7ff', '#6b8e5b', 0.95);
    hemi.position.set(0, 40, 0);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff4d4', 1.6);
    sun.position.set(24, 42, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 150;
    // DECISION: shadow frustum follows the player with texel snapping (updateShadow) so a 100x100 island stays sharp without shimmer.
    const s = 36;
    sun.shadow.camera.left = -s;
    sun.shadow.camera.right = s;
    sun.shadow.camera.top = s;
    sun.shadow.camera.bottom = -s;
    sun.shadow.bias = -0.0005;
    scene.add(sun);
    scene.add(shadowTarget);
    sun.target = shadowTarget;
    sunLight = sun;

    const fill = new THREE.DirectionalLight('#8ec5fc', 0.45);
    fill.position.set(-24, 16, -28);
    scene.add(fill);
  }

  // Surrounding ocean, shallow cove water, cloud sea, or volcanic sea
  const waterGeo = new THREE.CircleGeometry(420, 64);
  const waterMat = new THREE.MeshStandardMaterial({
    color: isFinal
      ? '#9a3412'
      : isStorm
        ? '#1e3a5f'
        : isSky
          ? '#f8fafc'
          : isCove
            ? '#06b6d4'
            : isMarine
              ? '#0369a1'
              : '#1b9aaa',
    roughness: isSky ? 1 : 0.25,
    metalness: isSky ? 0 : 0.12,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = isCove ? floorY + 0.04 : floorY - 1.35;
  waterMesh.receiveShadow = true;
  group.add(waterMesh);

  // Procedural terrain heightmap with irregular coastline and beach ring
  if (!isCove) {
    const groundColor = new THREE.Color(
      isFinal ? '#3f3f46' : isStorm ? '#3730a3' : isSky ? '#fde68a' : isMarine ? '#94a3b8' : '#7cb342',
    );
    const sandColor = new THREE.Color(isFinal ? '#57534e' : isStorm ? '#312e81' : '#f4d58d');
    const seabedColor = new THREE.Color('#0b4a5a');
    const terrainGeo = new THREE.PlaneGeometry(size, size, 56, 56);
    terrainGeo.rotateX(-Math.PI / 2);
    const pos = terrainGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const tmpColor = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const a = Math.atan2(z, x);
      const coastR = coastRadiusAt(a, seed);
      let y = 0;
      if (Math.abs(x) <= 4 && z >= 38) {
        y = 0;
      } else if (r > coastR + 4) {
        y = -3.3;
      } else if (r > coastR) {
        const t = (r - coastR) / 4;
        y = -3.0 * t * t;
      } else {
        // Gentle procedural undulation inside the land, kept tiny so gameplay stays flat.
        y = Math.sin(x * 0.11 + seed) * Math.cos(z * 0.13) * 0.12 - 0.12;
      }
      pos.setY(i, y);
      if (y < -0.5) tmpColor.copy(seabedColor);
      else if (r > coastR - 4.5) tmpColor.copy(sandColor).lerp(groundColor, 0.15);
      else tmpColor.copy(groundColor).lerp(sandColor, Math.max(0, 1 - r / 10) * 0.25);
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: isSky ? 0.95 : 0.88,
      metalness: isFinal || isStorm ? 0.08 : 0.02,
    });
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    terrain.position.y = floorY;
    terrain.receiveShadow = true;
    group.add(terrain);
  }

  // Dock pier at the arrival point
  const dockPos = level.dock?.position ?? { x: level.playerSpawn.x, y: floorY, z: 44 };
  const dockGroup = new THREE.Group();
  const pierMat = new THREE.MeshStandardMaterial({ color: isFinal ? '#3f3f46' : '#8d5a2f', roughness: 0.86 });
  const pier = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.32, 12), pierMat);
  pier.position.set(dockPos.x, dockPos.y + 0.16, dockPos.z + 1.5);
  pier.castShadow = true;
  pier.receiveShadow = true;
  dockGroup.add(pier);
  const postGeo = new THREE.CylinderGeometry(0.18, 0.22, 2.4, 8);
  for (const px of [-2.4, 2.4]) {
    for (const pz of [dockPos.z + 7.1, dockPos.z - 3.8]) {
      const post = new THREE.Mesh(postGeo, pierMat);
      post.position.set(dockPos.x + px, dockPos.y - 0.7, pz);
      post.castShadow = true;
      dockGroup.add(post);
    }
  }
  group.add(dockGroup);

  // Obstacles
  const crateMat = new THREE.MeshStandardMaterial({
    color: isStorm ? '#475569' : isMarine ? '#64748b' : '#c2864b',
    roughness: 0.82,
  });
  const crateTrimMat = new THREE.MeshStandardMaterial({
    color: isMarine ? '#1e3a8a' : '#7a4b24',
    roughness: 0.85,
  });
  const barrelMat = new THREE.MeshStandardMaterial({
    color: isStorm ? '#1e293b' : isMarine ? '#334155' : '#8d5524',
    roughness: 0.78,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: isStorm ? '#67e8f9' : isMarine ? '#93c5fd' : '#45505c',
    roughness: 0.4,
    metalness: 0.6,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: isFinal
      ? '#44403c'
      : isStorm
        ? '#312e81'
        : isSky
          ? '#fde68a'
          : isCove
            ? '#164e63'
            : isMarine
              ? '#cbd5e1'
              : '#9ea7ad',
    roughness: 0.85,
  });
  const platformMat = new THREE.MeshStandardMaterial({
    color: isFinal
      ? '#57534e'
      : isStorm
        ? '#4338ca'
        : isSky
          ? '#fef08a'
          : isCove
            ? '#155e75'
            : isMarine
              ? '#94a3b8'
              : '#b57b42',
    roughness: 0.76,
  });

  for (const ob of level.obstacles) {
    if (ob.kind === 'crate') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(ob.width, ob.height, ob.depth), crateMat);
      box.position.set(ob.x, ob.y + ob.height / 2, ob.z);
      box.castShadow = true;
      box.receiveShadow = true;
      group.add(box);
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(ob.width + 0.08, 0.16, ob.depth + 0.08),
        crateTrimMat,
      );
      trim.position.set(ob.x, ob.y + ob.height - 0.12, ob.z);
      group.add(trim);
    } else if (ob.kind === 'barrel') {
      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(ob.width * 0.46, ob.width * 0.42, ob.height, 14),
        barrelMat,
      );
      cyl.position.set(ob.x, ob.y + ob.height / 2, ob.z);
      cyl.castShadow = true;
      cyl.receiveShadow = true;
      group.add(cyl);
      const hoop = new THREE.Mesh(
        new THREE.CylinderGeometry(ob.width * 0.48, ob.width * 0.48, 0.12, 14),
        metalMat,
      );
      hoop.position.set(ob.x, ob.y + ob.height * 0.72, ob.z);
      group.add(hoop);
    } else if (ob.kind === 'pillar') {
      const p = new THREE.Mesh(new THREE.BoxGeometry(ob.width, ob.height, ob.depth), stoneMat);
      p.position.set(ob.x, ob.y + ob.height / 2, ob.z);
      p.castShadow = true;
      p.receiveShadow = true;
      group.add(p);
      const anchor = new THREE.Mesh(
        new THREE.TorusGeometry(0.34, 0.075, 8, 16),
        new THREE.MeshStandardMaterial({
          color: '#f7c948',
          emissive: '#f7c948',
          emissiveIntensity: 0.4,
        }),
      );
      anchor.position.set(ob.x, ob.y + ob.height + 0.3, ob.z);
      group.add(anchor);
    } else if (ob.kind === 'platform') {
      const plat = new THREE.Mesh(new THREE.BoxGeometry(ob.width, ob.height, ob.depth), platformMat);
      plat.position.set(ob.x, ob.y + ob.height / 2, ob.z);
      plat.castShadow = true;
      plat.receiveShadow = true;
      group.add(plat);
      // Coral/stone rim for cove platforms
      if (isCove) {
        const rim = new THREE.Mesh(
          new THREE.BoxGeometry(ob.width + 0.4, 0.14, ob.depth + 0.4),
          new THREE.MeshStandardMaterial({ color: '#0e7490', roughness: 0.8 }),
        );
        rim.position.set(ob.x, ob.y + 0.05, ob.z);
        group.add(rim);
      }
    }
  }

  // Camp markers & small props
  const campRingMat = new THREE.MeshStandardMaterial({
    color: isFinal ? '#f97316' : isCove ? '#67e8f9' : isMarine ? '#1d4ed8' : '#f4d35e',
    roughness: 0.65,
    side: THREE.DoubleSide,
  });
  const emberMat = new THREE.MeshStandardMaterial({
    color: '#fb923c',
    emissive: '#f97316',
    emissiveIntensity: 0.85,
  });
  for (const camp of level.camps ?? []) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(camp.radius - 0.35, camp.radius, 36),
      campRingMat,
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(camp.center.x, camp.center.y + 0.06, camp.center.z);
    group.add(ring);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.6, 8), metalMat);
    pole.position.set(camp.center.x, camp.center.y + 1.3, camp.center.z);
    pole.castShadow = true;
    group.add(pole);
    const flag = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.6, 0.06),
      new THREE.MeshStandardMaterial({
        color: isMarine ? '#1d4ed8' : isFinal ? '#b91c1c' : '#dc2626',
        roughness: 0.7,
        side: THREE.DoubleSide,
      }),
    );
    flag.position.set(camp.center.x + 0.58, camp.center.y + 2.25, camp.center.z);
    group.add(flag);

    const fire = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), emberMat);
    fire.position.set(camp.center.x + 1.4, camp.center.y + 0.35, camp.center.z + 1.2);
    group.add(fire);
  }

  // Boss arena ring, pillars, gate
  let gateObstacle: ObstacleDef | null = null;
  let gateBars: THREE.Group | null = null;
  let gateLocked = false;
  const bossArena = level.bossArena;
  if (bossArena) {
    const arenaY = isCove ? floorY + 1.2 : floorY;
    const arenaRing = new THREE.Mesh(
      new THREE.RingGeometry(bossArena.triggerRadius - 0.7, bossArena.triggerRadius, 48),
      new THREE.MeshStandardMaterial({
        color: isFinal ? '#ef4444' : isStorm ? '#22d3ee' : isSky ? '#facc15' : isCove ? '#67e8f9' : '#f97316',
        roughness: 0.55,
        side: THREE.DoubleSide,
      }),
    );
    arenaRing.rotation.x = -Math.PI / 2;
    arenaRing.position.set(bossArena.center.x, arenaY + 0.07, bossArena.center.z);
    group.add(arenaRing);

    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 5.4, 1.2), stoneMat);
      pillar.position.set(bossArena.gate.x + side * (bossArena.gate.width * 0.5 + 1), arenaY + 2.7, bossArena.gate.z);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      group.add(pillar);
    }

    gateBars = new THREE.Group();
    const barMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7, roughness: 0.3 });
    for (let i = 0; i < 7; i++) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 4.6, 8), barMat);
      bar.position.set(
        bossArena.gate.x - bossArena.gate.width * 0.45 + (i / 6) * bossArena.gate.width * 0.9,
        arenaY + 2.3,
        bossArena.gate.z,
      );
      bar.castShadow = true;
      gateBars.add(bar);
    }
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(bossArena.gate.width, 0.28, 0.3), barMat);
    crossbar.position.set(bossArena.gate.x, arenaY + 3.2, bossArena.gate.z);
    gateBars.add(crossbar);
    gateBars.visible = false;
    group.add(gateBars);

    gateObstacle = {
      id: 'boss_gate',
      x: bossArena.gate.x,
      y: arenaY,
      z: bossArena.gate.z,
      width: bossArena.gate.width + 2.4,
      height: 5.5,
      depth: 0.9,
      kind: 'pillar',
      walkable: false,
    };
  }

  // Theme landmarks (lighthouse, fort, ruins, storm rods, dragon-ship prow)
  buildLandmarks(group, level, theme, floorY, isCove, stoneMat, pierMat, metalMat);

  // Instanced scenery: trees, rocks, crates, barrels
  const rand = mulberry32(Math.floor((seed + 10) * 100000));
  const blocked = (x: number, z: number): boolean => {
    if (Math.abs(x) < 8 && z > 32) return true; // dock area
    for (const camp of level.camps ?? []) {
      if (Math.hypot(x - camp.center.x, z - camp.center.z) < camp.radius + 2.2) return true;
    }
    if (bossArena && Math.hypot(x - bossArena.center.x, z - bossArena.center.z) < bossArena.triggerRadius + 3) return true;
    if (Math.hypot(x, z) < 5) return true;
    for (const ob of level.obstacles) {
      if (Math.abs(x - ob.x) < ob.width * 0.5 + 1.4 && Math.abs(z - ob.z) < ob.depth * 0.5 + 1.4) return true;
    }
    return false;
  };

  const scatter = (count: number, minR: number, maxR: number): { x: number; z: number }[] => {
    const out: { x: number; z: number }[] = [];
    for (let i = 0; i < count * 8 && out.length < count; i++) {
      const a = rand() * Math.PI * 2;
      const r = minR + rand() * (maxR - minR);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (!isLandAt(x, z, level)) continue;
      if (blocked(x, z)) continue;
      if (out.some((p) => Math.hypot(p.x - x, p.z - z) < 3.2)) continue;
      out.push({ x, z });
    }
    return out;
  };

  const dummy = new THREE.Object3D();

  if (!isCove) {
    const treeSpots = scatter(46, 14, 40);
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 3.2, 7);
    trunkGeo.translate(0, 1.6, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4423', roughness: 0.9 });
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpots.length);
    const leafGeo = new THREE.SphereGeometry(1.9, 9, 7);
    leafGeo.translate(0, 4.3, 0);
    const leafMat = new THREE.MeshStandardMaterial({
      color: isFinal ? '#7f1d1d' : isStorm ? '#312e81' : isSky ? '#fbbf24' : '#2f9e44',
      roughness: 0.85,
    });
    const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, treeSpots.length);
    treeSpots.forEach((p, i) => {
      const s = 0.8 + rand() * 0.55;
      dummy.position.set(p.x, floorY, p.z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
      leafInst.setMatrixAt(i, dummy.matrix);
    });
    trunkInst.castShadow = true;
    leafInst.castShadow = true;
    group.add(trunkInst, leafInst);

    const rockSpots = scatter(34, 12, 41);
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: isMarine ? '#64748b' : '#78828a', roughness: 0.95 });
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockSpots.length);
    rockSpots.forEach((p, i) => {
      const s = 0.6 + rand() * 1.1;
      dummy.position.set(p.x, floorY + s * 0.35, p.z);
      dummy.rotation.set(rand(), rand() * Math.PI * 2, rand());
      dummy.scale.set(s, s * 0.7, s);
      dummy.updateMatrix();
      rockInst.setMatrixAt(i, dummy.matrix);
    });
    rockInst.castShadow = true;
    rockInst.receiveShadow = true;
    group.add(rockInst);
  }

  // Instanced crates & barrels around camps and docks
  const crateSpots: { x: number; y: number; z: number }[] = [];
  const barrelSpots: { x: number; y: number; z: number }[] = [];
  for (const camp of level.camps ?? []) {
    const a = (camp.id.charCodeAt(camp.id.length - 1) % 7) * 0.7;
    crateSpots.push({
      x: camp.center.x + Math.cos(a) * (camp.radius - 1.2),
      y: camp.center.y,
      z: camp.center.z + Math.sin(a) * (camp.radius - 1.2),
    });
    barrelSpots.push({
      x: camp.center.x + Math.cos(a + 1.8) * (camp.radius - 1.1),
      y: camp.center.y,
      z: camp.center.z + Math.sin(a + 1.8) * (camp.radius - 1.1),
    });
  }
  if (crateSpots.length > 0) {
    const cGeo = new THREE.BoxGeometry(1.5, 1.3, 1.5);
    cGeo.translate(0, 0.65, 0);
    const cInst = new THREE.InstancedMesh(cGeo, crateMat, crateSpots.length);
    crateSpots.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, rand() * 1.4, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cInst.setMatrixAt(i, dummy.matrix);
    });
    cInst.castShadow = true;
    cInst.receiveShadow = true;
    group.add(cInst);

    const bGeo = new THREE.CylinderGeometry(0.58, 0.52, 1.4, 10);
    bGeo.translate(0, 0.7, 0);
    const bInst = new THREE.InstancedMesh(bGeo, barrelMat, barrelSpots.length);
    barrelSpots.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, rand() * 3, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bInst.setMatrixAt(i, dummy.matrix);
    });
    bInst.castShadow = true;
    bInst.receiveShadow = true;
    group.add(bInst);
  }

  // Stylized clouds (pushed out for the larger island)
  const cloudMat = new THREE.MeshStandardMaterial({
    color: isFinal ? '#7f1d1d' : isStorm ? '#4c1d95' : '#ffffff',
    roughness: 1,
    emissive: isFinal ? '#450a0a' : isStorm ? '#312e81' : '#e6f2ff',
    emissiveIntensity: 0.25,
  });
  const puffGeo = new THREE.SphereGeometry(3.4, 10, 8);
  for (let i = 0; i < 10; i++) {
    const cloud = new THREE.Group();
    const angle = (i / 10) * Math.PI * 2 + 0.2;
    const dist = 95 + (i % 3) * 24;
    cloud.position.set(Math.cos(angle) * dist, 34 + (i % 3) * 6, Math.sin(angle) * dist);
    for (let j = 0; j < 3; j++) {
      const puff = new THREE.Mesh(puffGeo, cloudMat);
      puff.position.set((j - 1) * 3.4, j === 1 ? 1.1 : 0, 0);
      puff.scale.y = 0.62;
      cloud.add(puff);
    }
    group.add(cloud);
  }

  scene.add(group);

  const updateShadow = (playerPos: THREE.Vector3): void => {
    if (!sunLight) return;
    // Texel-snapped follow so shadows stay sharp and do not shimmer while moving.
    const snap = 1.0;
    const px = Math.round(playerPos.x / snap) * snap;
    const pz = Math.round(playerPos.z / snap) * snap;
    sunLight.position.set(px + 24, 42, pz + 20);
    shadowTarget.position.set(px, floorY, pz);
    shadowTarget.updateMatrixWorld();
  };

  const setGateLocked = (locked: boolean): void => {
    gateLocked = locked;
    if (gateBars) gateBars.visible = locked;
  };
  void gateLocked;

  return {
    group,
    obstacles: level.obstacles,
    waterMesh,
    gateObstacle,
    setGateLocked,
    updateShadow,
    dispose: () => {
      scene.remove(group);
      disposeObject3D(group);
    },
  };
}

function buildLandmarks(
  group: THREE.Group,
  _level: LevelData,
  theme: string,
  floorY: number,
  isCove: boolean,
  stoneMat: THREE.Material,
  woodMat: THREE.Material,
  metalMat: THREE.Material,
): void {
  const y = isCove ? floorY + 1.2 : floorY;
  const makeTower = (x: number, z: number, h: number, color: string): void => {
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.1, h * 0.45, 12), mat);
    base.position.set(x, y + h * 0.225, z);
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.5, h * 0.55, 12), mat);
    top.position.set(x, y + h * 0.72, z);
    top.castShadow = true;
    group.add(top);
    const lamp = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.1, 1.0, 12),
      new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#facc15', emissiveIntensity: 0.8 }),
    );
    lamp.position.set(x, y + h + 0.4, z);
    group.add(lamp);
  };
  const makeRuins = (x: number, z: number, color: string, count = 4): void => {
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + 0.4;
      const px = x + Math.cos(a) * 3.2;
      const pz = z + Math.sin(a) * 3.2;
      const h = 3.4 + (i % 2) * 1.6;
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.9, h, 0.9), mat);
      col.position.set(px, y + h / 2, pz);
      col.castShadow = true;
      group.add(col);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.35, 1.2), mat);
      cap.position.set(px, y + h + 0.15, pz);
      group.add(cap);
    }
    const arch = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.6, 1.0), mat);
    arch.position.set(x, y + 5.0, z);
    arch.castShadow = true;
    group.add(arch);
  };

  if (theme === 'dock') {
    makeTower(-13, 34, 7.2, '#f1f5f9');
    makeRuins(13, 34, '#b57b42', 3);
  } else if (theme === 'marine_base') {
    makeRuins(-13, 34, '#94a3b8', 4);
    makeTower(13, 34, 6.4, '#cbd5e1');
  } else if (theme === 'cove') {
    makeRuins(-13, 34, '#0e7490', 4);
    makeRuins(13, 34, '#155e75', 3);
  } else if (theme === 'sky') {
    makeRuins(-13, 34, '#fde68a', 4);
    makeRuins(13, 34, '#fef3c7', 3);
    // Floating golden pyramid motif
    const pyr = new THREE.Mesh(new THREE.ConeGeometry(2.6, 4.6, 4), stoneMat);
    pyr.position.set(0, y + 8.5, 2);
    pyr.rotation.y = Math.PI / 4;
    pyr.castShadow = true;
    group.add(pyr);
  } else if (theme === 'storm') {
    for (const lx of [-13, 13]) {
      for (let i = 0; i < 2; i++) {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 8 + i * 2, 6), metalMat);
        rod.position.set(lx + i * 1.6, y + 4 + i, 34);
        rod.castShadow = true;
        group.add(rod);
      }
    }
    // Storm fort wall pieces and two masts (theme landmark set, gap 5).
    for (const sx of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.4, 1.3), stoneMat);
      wall.position.set(sx * 9, y + 1.2, 30);
      wall.castShadow = true;
      wall.receiveShadow = true;
      group.add(wall);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 7.5, 8), woodMat);
      mast.position.set(sx * 4.5, y + 3.75, 29.5);
      mast.castShadow = true;
      group.add(mast);
      const yard = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.16, 0.16), woodMat);
      yard.position.set(sx * 4.5, y + 5.6, 29.5);
      group.add(yard);
    }
  } else {
    // final: dragon-ship masonry
    makeRuins(-13, 34, '#44403c', 4);
    makeRuins(13, 34, '#57534e', 4);
    const prow = new THREE.Mesh(new THREE.ConeGeometry(2.2, 5.2, 6), woodMat);
    prow.rotation.x = Math.PI / 2;
    prow.position.set(0, y + 2.8, 34);
    prow.castShadow = true;
    group.add(prow);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 9.5, 8), woodMat);
    mast.position.set(0, y + 4.8, 34);
    mast.castShadow = true;
    group.add(mast);
    const sail = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 4.0, 0.14),
      new THREE.MeshStandardMaterial({ color: '#7f1d1d', roughness: 0.8 }),
    );
    sail.position.set(0, y + 6.4, 34);
    group.add(sail);
  }
}

function createPlankTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#c88f53';
  ctx.fillRect(0, 0, 512, 512);
  const plankHeight = 64;
  for (let y = 0; y < 512; y += plankHeight) {
    const shade = (y / plankHeight) % 2 === 0 ? 12 : -8;
    ctx.fillStyle = `rgb(${198 + shade}, ${142 + shade}, ${84 + Math.floor(shade * 0.6)})`;
    ctx.fillRect(0, y, 512, plankHeight - 3);
    ctx.fillStyle = 'rgba(110, 65, 28, 0.14)';
    ctx.fillRect(0, y + 18, 512, 3);
    ctx.fillRect(0, y + 40, 512, 2);
    ctx.fillStyle = '#6f4522';
    ctx.fillRect(0, y + plankHeight - 3, 512, 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Kept for cove / themed dock floors if a future build needs them.
export function createStoneTexture(baseHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const c = new THREE.Color(baseHex);
  const r = Math.round(c.r * 255);
  const g = Math.round(c.g * 255);
  const b = Math.round(c.b * 255);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);
  const tile = 128;
  for (let y = 0; y < 512; y += tile) {
    for (let x = 0; x < 512; x += tile) {
      const alt = (x / tile + y / tile) % 2 === 0 ? 10 : -10;
      ctx.fillStyle = `rgb(${Math.max(0, Math.min(255, r + alt))}, ${Math.max(0, Math.min(255, g + alt))}, ${Math.max(0, Math.min(255, b + alt))})`;
      ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

void createPlankTexture;
