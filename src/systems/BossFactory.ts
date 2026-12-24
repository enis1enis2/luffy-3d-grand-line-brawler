import * as THREE from 'three';
import type { EnemyKind, LevelData, SpawnDef } from '../core/types';
import type { CameraRig } from '../core/CameraRig';
import { CaptainBrute } from '../entities/CaptainBrute';
import { FishmanCaptain } from '../entities/FishmanCaptain';
import type { Boss } from '../BossTypes';
import { MarineOfficer } from '../entities/MarineOfficer';
import { StormCaptain } from '../entities/StormCaptain';
import { TidalEmperor } from '../entities/TidalEmperor';
import type { Player } from '../entities/Player';
import type { AudioSystem } from './AudioSystem';
import { disposeObject3D } from './Dispose';
import type { ParticleSystem } from './ParticleSystem';

const BOSS_BASE_HP: Partial<Record<EnemyKind, number>> = {
  captain_brute: 460,
  marine_captain: 540,
  fishman_captain: 580,
  marine_vice_admiral: 620,
  storm_captain: 700,
  tidal_emperor: 780,
};

/** Narrow host surface needed to build boss encounters without reaching into Game privates. */
export interface BossFactoryHost {
  readonly scene: THREE.Scene;
  readonly level: LevelData;
  readonly audio: AudioSystem;
  readonly cameraRig: CameraRig;
  readonly particles: ParticleSystem;
  readonly player: Player;
  toastHold: number;
  activeBoss: Boss | null;
  showToast(text: string, duration: number): void;
  awakenGear5(): void;
  applyBossDifficulty(boss: Boss, baseHp: number): void;
}

/** Encounter construction extracted from Game.ts to keep the orchestrator smaller. */
export function createBossForGame(host: BossFactoryHost, spawn: SpawnDef): Boss {
  return new BossFactory(host).createBoss(spawn);
}

class BossFactory {
  private readonly scene: THREE.Scene;
  private readonly host: BossFactoryHost;

  constructor(host: BossFactoryHost) {
    this.host = host;
    this.scene = host.scene;
  }

  private get level(): LevelData {
    return this.host.level;
  }

  private get audio(): AudioSystem {
    return this.host.audio;
  }

  private get cameraRig(): CameraRig {
    return this.host.cameraRig;
  }

  private get particles(): ParticleSystem {
    return this.host.particles;
  }

  private get player(): Player {
    return this.host.player;
  }

  private showToast(text: string, duration: number): void {
    this.host.showToast(text, duration);
  }

  private get toastHold(): number {
    return this.host.toastHold;
  }

  private set toastHold(value: number) {
    this.host.toastHold = value;
  }

  private awakenGear5(): void {
    this.host.awakenGear5();
  }

  private get activeBoss(): Boss | null {
    return this.host.activeBoss;
  }

  private set activeBoss(value: Boss | null) {
    this.host.activeBoss = value;
  }

  private applyBossDifficulty(boss: Boss, baseHp: number): void {
    this.host.applyBossDifficulty(boss, baseHp);
  }
  public createBoss(spawn: SpawnDef): Boss {
    const bossSpawn = { x: spawn.x, y: Math.max(spawn.y, this.level.floorY), z: spawn.z };
    let boss: Boss;

    switch (spawn.kind) {
      case 'tidal_emperor': {
        const emperor = new TidalEmperor(this.scene, spawn.id, bossSpawn, {
          onPhaseChange: (phase) => {
            this.audio.playBossPhase();
            this.cameraRig.triggerShake(0.34, 0.28);
            emperor.triggerPhaseBurst();
            this.particles.spawnBurst(emperor.position, 26, phase === 3 ? '#ef4444' : '#fb923c', 9, 1.3);
            if (phase === 2) {
              this.toastHold = Math.max(this.toastHold, 1.4);
              this.showToast('TIDAL EMPEROR — PHASE 2!', 1.5);
              // DECISION: Gear 5 awakens in Tidal Emperor Phase 2 (if not already unlocked at LV 8), before the Phase 3 shield.
              if (!this.player.isGearUnlocked(5)) {
                this.awakenGear5();
              }
            } else {
              this.showToast('TIDAL EMPEROR — PHASE 3! GEAR 5 BREAKS THE AURA!', 1.9);
            }
          },
          onSlam: () => {
            this.audio.playBazookaBoom();
            this.cameraRig.triggerShake(0.36, 0.24);
            this.particles.spawnBurst(emperor.position, 22, '#fb923c', 8, 1.2);
          },
        });
        this.applyBossDifficulty(emperor, BOSS_BASE_HP.tidal_emperor ?? 780);
        boss = emperor;
        break;
      }
      case 'storm_captain': {
        const captain = new StormCaptain(this.scene, spawn.id, bossSpawn, {
          onPhaseChange: (phase) => {
            this.audio.playBossPhase();
            this.cameraRig.triggerShake(0.32, 0.25);
            captain.triggerPhaseBurst();
            this.showToast(`STORM CAPTAIN — PHASE ${phase}!`, 1.4);
          },
          onSlam: () => {
            this.audio.playBazookaBoom();
            this.cameraRig.triggerShake(0.28, 0.2);
            const color =
              captain.attackElement === 'lightning'
                ? '#fde047'
                : captain.attackElement === 'water'
                  ? '#38bdf8'
                  : captain.attackElement === 'wind'
                    ? '#a7f3d0'
                    : '#fb923c';
            this.particles.spawnBurst(captain.position, 18, color, 8, 1.05);
          },
        });
        this.applyBossDifficulty(captain, BOSS_BASE_HP.storm_captain ?? 700);
        boss = captain;
        break;
      }
      case 'marine_captain': {
        const officer = new MarineOfficer(
          this.scene,
          spawn.id,
          bossSpawn,
          {
            onPhaseChange: (phase) => {
              this.audio.playBossPhase();
              this.cameraRig.triggerShake(0.32, 0.25);
              officer.triggerPhaseBurst();
              this.showToast(`MARINE CAPTAIN — PHASE ${phase}!`, 1.4);
            },
            onBurst: () => {
              this.audio.playBazookaBoom();
              this.cameraRig.triggerShake(0.26, 0.2);
              this.particles.spawnBurst(officer.position, 18, '#93c5fd', 8, 1.0);
            },
          },
          'marine_captain',
          'MARINE CAPTAIN',
        );
        this.applyBossDifficulty(officer, BOSS_BASE_HP.marine_captain ?? 540);
        boss = officer;
        break;
      }
      case 'marine_vice_admiral': {
        const officer = new MarineOfficer(
          this.scene,
          spawn.id,
          bossSpawn,
          {
            onPhaseChange: (phase) => {
              this.audio.playBossPhase();
              this.cameraRig.triggerShake(0.32, 0.25);
              officer.triggerPhaseBurst();
              this.showToast(`MARINE VICE ADMIRAL — PHASE ${phase}!`, 1.4);
            },
            onBurst: () => {
              this.audio.playBazookaBoom();
              this.cameraRig.triggerShake(0.26, 0.2);
              this.particles.spawnBurst(officer.position, 18, '#93c5fd', 8, 1.0);
            },
          },
          'marine_vice_admiral',
          'MARINE VICE ADMIRAL',
        );
        this.applyBossDifficulty(officer, BOSS_BASE_HP.marine_vice_admiral ?? 620);
        boss = officer;
        break;
      }
      case 'fishman_captain': {
        const fishman = new FishmanCaptain(this.scene, spawn.id, bossSpawn, {
          onPhaseChange: (phase) => {
            this.audio.playBossPhase();
            this.cameraRig.triggerShake(0.32, 0.25);
            fishman.triggerPhaseBurst();
            this.particles.spawnBurst(fishman.position, 20, '#38bdf8', 8.5, 1.1);
            this.showToast(`FISHMAN CAPTAIN — PHASE ${phase}!`, 1.4);
          },
          onSlam: () => {
            this.audio.playBazookaBoom();
            this.cameraRig.triggerShake(0.28, 0.2);
            this.particles.spawnBurst(fishman.position, 16, '#22d3ee', 7, 1.0);
          },
        });
        this.applyBossDifficulty(fishman, BOSS_BASE_HP.fishman_captain ?? 580);
        boss = fishman;
        break;
      }
      case 'captain_brute': {
        const brute = new CaptainBrute(this.scene, spawn.id, bossSpawn, {
          onPhaseChange: (phase) => {
            this.audio.playBossPhase();
            this.cameraRig.triggerShake(0.32, 0.25);
            brute.triggerPhaseBurst();
            this.showToast(`CAPTAIN BRUTE — PHASE ${phase}!`, 1.4);
          },
          onSlam: () => {
            this.audio.playBazookaBoom();
            this.cameraRig.triggerShake(0.28, 0.2);
            this.particles.spawnBurst(brute.position, 16, '#fb923c', 7, 1.0);
          },
        });
        this.applyBossDifficulty(brute, BOSS_BASE_HP.captain_brute ?? 460);
        boss = brute;
        break;
      }
      default:
        throw new Error(`Unknown boss kind: ${spawn.kind}`);
    }

    if (this.activeBoss) {
      this.activeBoss.root.parent?.remove(this.activeBoss.root);
      disposeObject3D(this.activeBoss.root);
    }
    this.activeBoss = boss;
    return boss;
  }

}
