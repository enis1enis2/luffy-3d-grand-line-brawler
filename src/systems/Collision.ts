import * as THREE from 'three';
import type { ObstacleDef } from '../core/types';

/**
 * Push a circular XZ entity away from obstacles it overlaps horizontally
 * (unless it is standing on top of a walkable obstacle).
 */
export function resolveEntityObstacles(
  pos: THREE.Vector3,
  radius: number,
  obstacles: ObstacleDef[],
  floorY: number,
  velocityY = 0,
  entityHeight = 1.9,
): number {
  let groundY = floorY;

  for (let pass = 0; pass < 2; pass++) {
    for (const ob of obstacles) {
      const halfW = ob.width * 0.5;
      const halfD = ob.depth * 0.5;
      const topY = ob.y + ob.height;

      const closestX = THREE.MathUtils.clamp(pos.x, ob.x - halfW, ob.x + halfW);
      const closestZ = THREE.MathUtils.clamp(pos.z, ob.z - halfD, ob.z + halfD);
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        if (ob.walkable && pos.y >= topY - 0.35 && velocityY <= 0.1) {
          groundY = Math.max(groundY, topY);
        } else if (pos.y < topY - 0.05 && pos.y + entityHeight > ob.y + 0.05) {
          const dist = Math.sqrt(distSq);
          if (dist > 0.0001) {
            const push = radius - dist;
            pos.x += (dx / dist) * push;
            pos.z += (dz / dist) * push;
          } else {
            // Inside box center fallback: push along smallest axis
            const penX = halfW + radius - Math.abs(pos.x - ob.x);
            const penZ = halfD + radius - Math.abs(pos.z - ob.z);
            if (penX < penZ) {
              pos.x += pos.x >= ob.x ? penX : -penX;
            } else {
              pos.z += pos.z >= ob.z ? penZ : -penZ;
            }
          }
        }
      }
    }
  }

  return groundY;
}

/**
 * Keep an entity inside the 100x100 island footprint (coordinates -R..+R).
 * DECISION: clamp as a square so the whole island footprint stays walkable.
 */
export function clampToArena(pos: THREE.Vector3, radius: number, arenaRadius: number): void {
  const max = Math.max(0, arenaRadius - radius - 0.65);
  pos.x = THREE.MathUtils.clamp(pos.x, -max, max);
  pos.z = THREE.MathUtils.clamp(pos.z, -max, max);
}

/**
 * True when (x, z) is over a walkable obstacle top (used to keep enemies on
 * cove platform walkways instead of walking down into the water).
 */
export function isOnPlatform(x: number, z: number, obstacles: ObstacleDef[]): boolean {
  for (const ob of obstacles) {
    if (!ob.walkable) continue;
    if (Math.abs(x - ob.x) <= ob.width * 0.5 && Math.abs(z - ob.z) <= ob.depth * 0.5) {
      return true;
    }
  }
  return false;
}

/**
 * Distance from point P to line segment AB in 3D, useful for stretch-arm capsule hits.
 */
export function pointToSegmentDistanceSq(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (lenSq > 0.00001) {
    t = ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / lenSq;
    t = Math.max(0, Math.min(1, t));
  }
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  return dx * dx + dy * dy + dz * dz;
}
