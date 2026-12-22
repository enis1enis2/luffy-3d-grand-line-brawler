import * as THREE from 'three';
import type { CameraRig } from '../core/CameraRig';
import type { ScreenMode } from '../ui/HUD';
import type { Enemy } from '../entities/Enemy';
import type { Player } from '../entities/Player';
import type { AudioSystem } from './AudioSystem';
import type { ParticleSystem } from './ParticleSystem';
import { CONQUEROR_WILLPOWER_THRESHOLD } from './Progression';

export type HakiMomentKind = 'observation' | 'armament' | 'conqueror';

/** Narrow host surface for cosmetic Haki callouts and Gear finishers (no stat changes). */
export interface HakiHost {
  readonly scene: THREE.Scene;
  readonly audio: AudioSystem;
  readonly particles: ParticleSystem;
  readonly cameraRig: CameraRig;
  getPlayer(): Player;
  getEnemies(): Enemy[];
  getScreen(): ScreenMode;
  getSignatureCooldown(): number;
  setSignatureCooldown(seconds: number): void;
  showToast(text: string, duration: number): void;
  spawnFloatingText(
    origin: THREE.Vector3,
    heightOffset: number,
    text: string,
    color: string,
    life: number,
  ): void;
  registerConquerorKo(enemy: Enemy): void;
  computeAttackDir(): THREE.Vector3;
}

const RING_DURATION = 0.45;
const FINISHER_COOLDOWN = 6;

/**
 * One place for Haki moment cues (Observation, Armament, Conqueror) and one
 * Luffy-style signature finisher per Gear. Strictly cosmetic — damage and
 * cooldowns still come from the Player attack pipeline.
 */
export class HakiEffects {
  private readonly host: HakiHost;
  private readonly ring: THREE.Mesh;
  private ringTimer = 0;

  constructor(host: HakiHost) {
    this.host = host;
    // Expanding Haki shockwave ring VFX
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 1.15, 36),
      new THREE.MeshBasicMaterial({
        color: '#a855f7',
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.12;
    this.ring.visible = false;
    host.scene.add(this.ring);
  }

  public reset(): void {
    this.ringTimer = 0;
    this.ring.visible = false;
  }

  public update(dt: number): void {
    if (this.ringTimer <= 0) return;
    this.ringTimer = Math.max(0, this.ringTimer - dt);
    const t = 1 - this.ringTimer / RING_DURATION;
    this.ring.scale.setScalar(0.8 + t * 8.5);
    (this.ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t);
    if (this.ringTimer === 0) this.ring.visible = false;
  }

  /** Cosmetic Haki moments only — no new power stats or power creep. */
  public recordMoment(kind: HakiMomentKind, origin?: THREE.Vector3): void {
    const at = origin ?? this.host.getPlayer().position;
    if (kind === 'observation') {
      this.host.spawnFloatingText(at, 2.45, 'OBSERVATION HAKI!', '#67e8f9', 0.9);
      this.host.particles.spawnBurst(at, 8, '#a5f3fc', 4.5, 0.65);
      return;
    }
    if (kind === 'armament') {
      this.host.spawnFloatingText(at, 1.8, 'ARMAMENT SPARK!', '#0f172a', 0.8);
      this.host.particles.spawnBurst(at, 6, '#111827', 3.5, 0.5);
      return;
    }
    this.host.spawnFloatingText(at, 2.0, "CONQUEROR'S INTIMIDATION!", '#d8b4fe', 0.9);
    this.host.particles.spawnBurst(at, 10, '#c084fc', 5, 0.7);
  }

  public triggerSignatureFinisher(): void {
    const cooldown = this.host.getSignatureCooldown();
    if (cooldown > 0) {
      this.host.showToast(`FINISHER READY IN ${cooldown.toFixed(1)}s`, 0.8);
      return;
    }
    const player = this.host.getPlayer();
    if (player.attackPhase !== 'IDLE' || player.pistolCooldown > 0 || player.bazookaCooldown > 0) return;
    const dir = this.host.computeAttackDir();
    let name = '';
    let color = '#fde047';
    if (player.gear === 2) {
      name = 'JET STAMP!';
      color = '#fdba74';
      player.tryPistol(dir);
    } else if (player.gear === 3) {
      name = 'GIANT PISTOL SLAM!';
      player.tryBazooka(dir);
    } else if (player.gear === 4) {
      const stance = player.gear4Stance;
      name = stance === 'snake' ? 'CONQUEROR SNAKE SHOT!' : stance === 'tank' ? 'TANKMAN COUNTER!' : 'KONG GUN!';
      player.tryBazooka(dir);
    } else if (player.gear === 5) {
      name = 'CARTOON MALLET!';
      player.tryBazooka(dir);
    } else {
      name = 'GUM-GUM PISTOL FINISHER!';
      player.tryPistol(dir);
    }
    this.host.setSignatureCooldown(FINISHER_COOLDOWN);
    this.host.audio.playBazookaBoom();
    this.host.cameraRig.triggerShake(0.3, 0.22);
    this.host.spawnFloatingText(player.position, 2.6, name, color, 1.2);
    this.host.particles.spawnBurst(
      new THREE.Vector3(player.position.x, player.position.y + 1.2, player.position.z),
      20,
      color,
      8,
      1.0,
    );
    this.host.showToast(name, 1.1);
  }

  public triggerConquerorBurst(): void {
    const player = this.host.getPlayer();
    if (player.haki < 50 || player.hakiCooldown > 0 || this.host.getScreen() !== 'PLAYING') return;
    player.haki -= 50;
    player.hakiCooldown = player.hakiMaxCooldown;
    this.ringTimer = RING_DURATION;
    this.ring.visible = true;
    this.ring.position.set(player.position.x, player.position.y + 0.15, player.position.z);
    this.ring.scale.setScalar(0.8);
    this.host.audio.playHakiBurst();
    this.host.cameraRig.triggerShake(0.32, 0.24);
    this.host.particles.spawnBurst(
      new THREE.Vector3(player.position.x, player.position.y + 1.2, player.position.z),
      22,
      '#c084fc',
      9,
      1.1,
    );
    this.host.showToast("CONQUEROR'S BURST!", 1.1);
    this.recordMoment('conqueror');

    for (const e of this.host.getEnemies()) {
      if (!e.alive) continue;
      const dist = Math.hypot(e.position.x - player.position.x, e.position.z - player.position.z);
      if (dist > 8.5) continue;
      const result = e.applyConqueror(CONQUEROR_WILLPOWER_THRESHOLD);
      if (result === 'stunned') {
        this.host.spawnFloatingText(e.position, e.height + 0.7, 'STUNNED!', '#c084fc', 0.9);
      } else if (result === 'ko') {
        // Conqueror's KO deals 0 damage and only affects weak-willed regular enemies.
        this.host.registerConquerorKo(e);
        if (this.host.getScreen() !== 'PLAYING') break;
      }
    }
  }
}
