import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { resolveEntityObstacles, clampToArena, isOnPlatform, pointToSegmentDistanceSq } from '../src/systems/Collision';

describe('Collision', () => {
  it('resolveEntityObstacles pushes out of a solid obstacle', () => {
    const pos = new THREE.Vector3(0, 0, 0);
    const obstacles = [{ x: 0, z: 0, y: 0, width: 2, depth: 2, height: 2, walkable: false }] as any;
    resolveEntityObstacles(pos, 1, obstacles, 0);
    // Player should be pushed outside the 1-radius overlap (dist from center >= 1 + something)
    const dist = Math.hypot(pos.x, pos.z);
    expect(dist).toBeGreaterThan(1);
  });

  it('resolveEntityObstacles grounds on a walkable platform', () => {
    const pos = new THREE.Vector3(0, 6, 0);
    const obstacles = [{ x: 0, z: 0, y: 5, width: 4, depth: 4, height: 1, walkable: true }] as any;
    const groundY = resolveEntityObstacles(pos, 1, obstacles, 0, 0, 1.9);
    // Standing on top (y >= topY-0.35) -> groundY = topY = 6
    expect(groundY).toBe(6);
  });

  it('clampToArena keeps entity inside radius', () => {
    const pos = new THREE.Vector3(200, 0, 200);
    clampToArena(pos, 1, 50);
    expect(pos.x).toBeLessThanOrEqual(48.35);
    expect(pos.x).toBeGreaterThanOrEqual(-48.35);
  });

  it('isOnPlatform detects walkable platform', () => {
    const obstacles = [{ x: 10, z: 10, y: 0, width: 4, depth: 4, height: 1, walkable: true }] as any;
    expect(isOnPlatform(10, 10, obstacles)).toBe(true);
    expect(isOnPlatform(20, 20, obstacles)).toBe(false);
  });

  it('pointToSegmentDistanceSq is 0 on segment and grows off it', () => {
    expect(pointToSegmentDistanceSq(0, 0, 0, 0, 0, 0, 10, 0, 0)).toBe(0);
    expect(pointToSegmentDistanceSq(10, 0, 0, 0, 0, 0, 0, 0, 10)).toBe(100);
  });
});
