import * as THREE from 'three';
import type { ObstacleDef } from './types';

export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;
  public yaw = 0; // radians, 0 looks toward -Z
  public pitch = 0.32;
  private distance = 10.5;
  private readonly baseDistance = 10.5;
  private readonly baseFov = 56;
  private minPitch = 0.08;
  private maxPitch = 1.15;
  private sensitivity = 0.0028;

  private currentPos = new THREE.Vector3(0, 5, 10);
  private currentLookAt = new THREE.Vector3(0, 1.5, 0);
  private shakeTimer = 0;
  private shakeDuration = 0;
  private shakeIntensity = 0;
  private shakeElapsed = 0;
  private fovKick = 0;
  private distanceKick = 0;
  private reduceMotion = false;

  private readonly forwardVec = new THREE.Vector3();
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLookAt = new THREE.Vector3();

  constructor(aspect: number) {
    // Far plane is large enough for the 100x100 islands and the ocean horizon.
    this.camera = new THREE.PerspectiveCamera(this.baseFov, aspect, 0.2, 320);
    this.camera.position.copy(this.currentPos);
  }

  public setReduceMotion(enabled: boolean): void {
    this.reduceMotion = enabled;
    if (enabled) {
      this.shakeTimer = 0;
      this.shakeIntensity = 0;
      this.fovKick = 0;
      this.distanceKick = 0;
      this.camera.fov = this.baseFov;
      this.camera.updateProjectionMatrix();
    }
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public applyMouseLook(dx: number, dy: number): void {
    this.yaw -= dx * this.sensitivity;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch + dy * this.sensitivity,
      this.minPitch,
      this.maxPitch,
    );
  }

  public rotateYaw(delta: number): void {
    this.yaw += delta;
  }

  public resetYaw(): void {
    this.yaw = 0;
  }

  public triggerShake(intensity: number, duration: number): void {
    if (this.reduceMotion) return;
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeDuration = Math.max(this.shakeDuration, duration);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
    if (this.shakeElapsed <= 0) this.shakeElapsed = 0;
  }

  /** Short FOV pop used on dashes and Gear swaps. Disabled by Reduce Motion. */
  public triggerFovKick(amount: number): void {
    if (this.reduceMotion) return;
    this.fovKick = Math.max(this.fovKick, amount);
  }

  /** Subtle camera pull-back used for Gear transformation beats. */
  public triggerDistancePush(amount: number): void {
    if (this.reduceMotion) return;
    this.distanceKick = Math.max(this.distanceKick, amount);
  }

  public getForwardXZ(target = new THREE.Vector3()): THREE.Vector3 {
    target.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    return target.normalize();
  }

  public getRightXZ(target = new THREE.Vector3()): THREE.Vector3 {
    this.getForwardXZ(this.forwardVec);
    target.crossVectors(this.forwardVec, THREE.Object3D.DEFAULT_UP);
    return target.normalize();
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    lockTargetPos: THREE.Vector3 | null,
    arenaRadius: number,
    floorY: number,
    obstacles: readonly ObstacleDef[] = [],
  ): void {
    // Softly align camera yaw behind Luffy toward the lock-on target
    if (lockTargetPos) {
      const toTargetX = lockTargetPos.x - playerPos.x;
      const toTargetZ = lockTargetPos.z - playerPos.z;
      const distSq = toTargetX * toTargetX + toTargetZ * toTargetZ;
      if (distSq > 0.25) {
        const targetYaw = Math.atan2(-toTargetX, -toTargetZ);
        let diff = targetYaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * Math.min(1, dt * 6.5);
      }
      this.desiredLookAt.set(
        THREE.MathUtils.lerp(playerPos.x, lockTargetPos.x, 0.35),
        THREE.MathUtils.lerp(playerPos.y + 1.45, lockTargetPos.y + 1.2, 0.35),
        THREE.MathUtils.lerp(playerPos.z, lockTargetPos.z, 0.35),
      );
    } else {
      this.desiredLookAt.set(playerPos.x, playerPos.y + 1.55, playerPos.z);
    }

    // Ease distance kick back to base distance
    if (this.distanceKick > 0.001) {
      this.distanceKick *= Math.exp(-7 * dt);
    } else {
      this.distanceKick = 0;
    }
    const activeDistance = this.baseDistance + this.distanceKick;
    this.distance += (activeDistance - this.distance) * Math.min(1, dt * 9);

    const horizDist = Math.cos(this.pitch) * this.distance;
    const vertDist = Math.sin(this.pitch) * this.distance;

    const offsetX = Math.sin(this.yaw) * horizDist;
    const offsetZ = Math.cos(this.yaw) * horizDist;

    this.desiredPos.set(
      playerPos.x + offsetX,
      playerPos.y + 1.6 + vertDist,
      playerPos.z + offsetZ,
    );

    // DECISION: camera bounds follow the same square 100x100 footprint as Collision.clampToArena,
    // with a 12-unit margin so the camera may sit just outside the shore.
    const maxCam = Math.max(arenaRadius + 12, 30);
    this.desiredPos.x = THREE.MathUtils.clamp(this.desiredPos.x, -maxCam, maxCam);
    this.desiredPos.z = THREE.MathUtils.clamp(this.desiredPos.z, -maxCam, maxCam);

    // Floor avoidance
    this.desiredPos.y = Math.max(floorY + 1.1, this.desiredPos.y);

    // Obstacle / wall occlusion avoidance (segment from player chest to desiredPos)
    if (obstacles.length > 0) {
      const ox = playerPos.x;
      const oy = playerPos.y + 1.5;
      const oz = playerPos.z;
      const dx = this.desiredPos.x - ox;
      const dy = this.desiredPos.y - oy;
      const dz = this.desiredPos.z - oz;
      let minT = 1.0;

      for (const ob of obstacles) {
        const halfW = ob.width * 0.5 + 0.25;
        const halfD = ob.depth * 0.5 + 0.25;
        const minX = ob.x - halfW;
        const maxX = ob.x + halfW;
        const minY = ob.y;
        const maxY = ob.y + ob.height + 0.2;
        const minZ = ob.z - halfD;
        const maxZ = ob.z + halfD;

        // Allocation-free slab test on X, then Y, then Z (called for every obstacle each frame).
        let t0 = 0;
        let t1 = minT;
        let hit = true;
        let s0 = 0;
        let s1 = 0;
        let swap = 0;
        if (Math.abs(dx) < 1e-6) {
          if (ox < minX || ox > maxX) hit = false;
        } else {
          s0 = (minX - ox) / dx;
          s1 = (maxX - ox) / dx;
          if (s0 > s1) { swap = s0; s0 = s1; s1 = swap; }
          t0 = Math.max(t0, s0);
          t1 = Math.min(t1, s1);
          if (t0 > t1) hit = false;
        }
        if (hit) {
          if (Math.abs(dy) < 1e-6) {
            if (oy < minY || oy > maxY) hit = false;
          } else {
            s0 = (minY - oy) / dy;
            s1 = (maxY - oy) / dy;
            if (s0 > s1) { swap = s0; s0 = s1; s1 = swap; }
            t0 = Math.max(t0, s0);
            t1 = Math.min(t1, s1);
            if (t0 > t1) hit = false;
          }
        }
        if (hit) {
          if (Math.abs(dz) < 1e-6) {
            if (oz < minZ || oz > maxZ) hit = false;
          } else {
            s0 = (minZ - oz) / dz;
            s1 = (maxZ - oz) / dz;
            if (s0 > s1) { swap = s0; s0 = s1; s1 = swap; }
            t0 = Math.max(t0, s0);
            t1 = Math.min(t1, s1);
            if (t0 > t1) hit = false;
          }
        }
        if (hit && t0 > 0.05 && t0 < minT) {
          minT = Math.max(0.2, t0 - 0.04);
        }
      }

      if (minT < 1.0) {
        this.desiredPos.set(ox + dx * minT, oy + dy * minT, oz + dz * minT);
      }
    }

    const smooth = 1 - Math.exp(-10 * dt);
    this.currentPos.lerp(this.desiredPos, smooth);
    this.currentLookAt.lerp(this.desiredLookAt, 1 - Math.exp(-12 * dt));

    this.camera.position.copy(this.currentPos);

    // Deterministic, damped shake: smoothed sine waves, no per-frame randomness.
    if (this.shakeTimer > 0 && !this.reduceMotion) {
      this.shakeElapsed += dt;
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const t = this.shakeElapsed;
      const fade = this.shakeDuration > 0 ? this.shakeTimer / this.shakeDuration : 0;
      const amp = this.shakeIntensity * fade * fade;
      const lateral = Math.sin(t * 61) * 0.65 + Math.sin(t * 97 + 1.3) * 0.35;
      const vertical = Math.sin(t * 73 + 0.7) * 0.65 + Math.sin(t * 113) * 0.35;
      this.camera.position.x += lateral * amp;
      this.camera.position.y += vertical * amp;
      this.camera.position.z += Math.sin(t * 53 + 2.1) * amp * 0.4;
      if (this.shakeTimer === 0) {
        this.shakeIntensity = 0;
        this.shakeDuration = 0;
        this.shakeElapsed = 0;
      }
    }

    // FOV kick recovery (dash / heavy impact)
    if (!this.reduceMotion) {
      if (Math.abs(this.fovKick) > 0.01) {
        this.fovKick *= Math.exp(-8 * dt);
      } else {
        this.fovKick = 0;
      }
      const nextFov = this.baseFov + this.fovKick;
      if (Math.abs(this.camera.fov - nextFov) > 0.01) {
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }
    }

    this.camera.lookAt(this.currentLookAt);
  }
}
