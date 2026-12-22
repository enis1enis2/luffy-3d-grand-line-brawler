import * as THREE from 'three';
import type { CameraRig } from '../core/CameraRig';
import type { AttackKind } from '../core/types';
import type { Enemy } from '../entities/Enemy';
import type { Player, PlayerAttackCallbacks } from '../entities/Player';
import type { AudioSystem } from './AudioSystem';
import type { CombatEvents } from './CombatSystem';
import type { ParticleSystem } from './ParticleSystem';

export type KoAttackKind = AttackKind | 'reflect' | 'conqueror';

/** Narrow host surface used by the player and combat feedback callbacks. */
export interface CombatHandlerHost {
  readonly audio: AudioSystem;
  readonly particles: ParticleSystem;
  readonly cameraRig: CameraRig;
  readonly tmpVec: THREE.Vector3;
  getPlayer(): Player;
  getPowerLevel(): number;
  showToast(text: string, duration: number): void;
  spawnFloatingText(
    origin: THREE.Vector3,
    heightOffset: number,
    text: string,
    color: string,
    life: number,
  ): void;
  addComboHit(): void;
  registerKo(enemy: Enemy, opts: { sneak: boolean; attackKind: KoAttackKind }): void;
  enterDefeat(): void;
  canStartArmorHint(): boolean;
  startArmorHint(): void;
  clearToastHold(): void;
  notePlayerHit(damage: number, isSeastone: boolean): void;
}

/** Player action feedback: sounds, particles, gear-change toasts. */
export function createPlayerCallbacks(host: CombatHandlerHost): PlayerAttackCallbacks {
  const { audio, cameraRig, particles, tmpVec } = host;

  return {
    onAttackStart: (kind) => {
      if (kind === 'pistol') audio.playStretch();
      else if (kind === 'bazooka') audio.playBazookaCharge();
    },
    onGatlingTick: () => audio.playGatlingTick(),
    onBazookaLaunch: () => audio.playBazookaBoom(),
    onDash: () => {
      const player = host.getPlayer();
      audio.playDash();
      cameraRig.triggerFovKick(4.5);
      particles.spawnBurst(
        tmpVec.copy(player.position).setY(player.position.y + 0.8),
        8,
        '#bae6fd',
        4.5,
        0.75,
        4,
      );
    },
    onBalloon: () => {
      const player = host.getPlayer();
      audio.playBalloon();
      particles.spawnBurst(
        new THREE.Vector3(player.position.x, player.position.y + 1.1, player.position.z),
        14,
        '#fde047',
        5,
        0.9,
      );
    },
    onRocket: () => {
      const player = host.getPlayer();
      audio.playRocket();
      particles.spawnBurst(
        new THREE.Vector3(player.position.x, player.position.y + 1.0, player.position.z),
        10,
        '#facc15',
        5.5,
        0.85,
      );
    },
    onGearChange: (gear, stance) => {
      const player = host.getPlayer();
      audio.playGearSwitch(gear);
      cameraRig.triggerDistancePush(0.85);
      particles.spawnBurst(
        new THREE.Vector3(player.position.x, player.position.y + 1.1, player.position.z),
        gear === 5 ? 24 : 14,
        gear === 5
          ? '#f8fafc'
          : gear === 2
            ? '#f472b6'
            : gear === 3
              ? '#facc15'
              : gear === 4
                ? stance === 'snake'
                  ? '#a78bfa'
                  : stance === 'tank'
                    ? '#64748b'
                    : '#ef4444'
                : '#e2e8f0',
        gear === 5 ? 8 : 6,
        gear === 5 ? 1.2 : 0.95,
      );
      if (gear === 1 && player.tarnishedTimer > 0) {
        host.showToast('TARNISHED! Gears locked for 12s — stamina regen reduced.', 1.6);
        return;
      }
      if (gear === 1 && player.gear5ExhaustTimer > 0) {
        host.showToast('EXHAUSTED — HUNGRY AND SLOW FOR 5s!', 1.6);
        return;
      }
      if (gear === 1 && player.gear3WeakTimer > 0) {
        host.showToast('SHRUNKEN LEGS! No jump or gear swap for 4s.', 1.6);
        return;
      }
      const label =
        gear === 5
          ? 'GEAR 5!'
          : gear === 4
            ? `GEAR 4 — ${stance.toUpperCase()}!`
            : gear === 3
              ? 'GEAR 3!'
              : gear === 2
                ? 'GEAR 2 — JET!'
                : 'GEAR 1';
      if (gear !== 1) host.clearToastHold();
      host.showToast(label, 1.05);
    },
    onTrail: (kind, pos) => {
      const isCloud = kind === 'cloud';
      tmpVec.set(
        pos.x + (Math.random() - 0.5) * 0.5,
        pos.y + 0.35 + Math.random() * 0.5,
        pos.z + (Math.random() - 0.5) * 0.5,
      );
      particles.spawnBurst(
        tmpVec,
        isCloud ? 2 : 1,
        isCloud ? '#f8fafc' : '#f9a8d4',
        isCloud ? 2.0 : 1.3,
        isCloud ? 0.9 : 0.42,
        1.8,
      );
    },
    onJump: (pos) => {
      tmpVec.set(pos.x, pos.y + 0.1, pos.z);
      particles.spawnBurst(tmpVec, 5, '#e7e5e4', 2.6, 0.45, 3);
    },
    onLand: (pos) => {
      tmpVec.set(pos.x, pos.y + 0.1, pos.z);
      particles.spawnBurst(tmpVec, 7, '#e7e5e4', 3.2, 0.55, 4);
    },
    onBounce: (pos) => {
      tmpVec.set(pos.x, pos.y + 0.9, pos.z);
      particles.spawnBurst(tmpVec, 10, '#ef4444', 5.5, 0.8, 5);
      audio.playBalloon();
    },
  };
}

/** Combat hit/defeat feedback: combo, popups, armor hints, player hurt/defeat. */
export function createCombatCallbacks(host: CombatHandlerHost): CombatEvents {
  const { audio, particles } = host;

  return {
    onEnemyHit: (enemy, dmg, killed, heavy, attackKind, reduced, sneak) => {
      const player = host.getPlayer();
      host.addComboHit();
      if (sneak) {
        host.spawnFloatingText(enemy.position, enemy.height + 1.35, 'Surprise!', '#fde047', 0.95);
      }
      if (player.gear === 4 && player.gear4Stance === 'bounce') {
        player.bounceOff(enemy.position);
      }
      if (killed) {
        host.registerKo(enemy, { sneak: Boolean(sneak), attackKind });
      } else {
        audio.playHit(heavy);
        host.spawnFloatingText(
          enemy.position,
          enemy.height + 0.5,
          `${dmg}`,
          reduced ? '#93c5fd' : heavy ? '#fb923c' : '#ffe066',
          0.7,
        );
        if (
          reduced &&
          enemy.kind === 'seastone_hunter' &&
          !player.armamentActive &&
          host.canStartArmorHint()
        ) {
          host.startArmorHint();
          host.showToast('SEASTONE ARMOR — PRESS H FOR ARMAMENT HARDENING!', 1.4);
        } else if (
          reduced &&
          enemy.kind === 'tidal_emperor' &&
          host.getPowerLevel() < 4 &&
          host.canStartArmorHint()
        ) {
          host.startArmorHint();
          host.showToast('SCALES RESIST — GEAR 3 (LV 4) BREAKS THEM!', 1.4);
        }
      }
      if (attackKind === 'reflect') {
        host.showToast('REFLECT HIT!', 0.8);
      }
    },
    onShieldBlocked: (_enemy, needsGear5) => {
      audio.playShieldClang();
      host.showToast(
        needsGear5 ? 'GEAR 5 (Press 5) BREAKS THE AURA!' : 'BLOCKED — Use Bazooka (L) or flank!',
        1.1,
      );
    },
    onShieldBroken: (enemy) => {
      audio.playShieldBreak();
      host.showToast(
        enemy.kind === 'tidal_emperor' ? 'TIDAL AURA BROKEN!' : 'GUARD BREAK!',
        1.15,
      );
    },
    onReflected: () => {
      audio.playReflect();
      host.showToast('BALLOON REFLECT!', 0.9);
    },
    onLightningImmune: () => {
      const player = host.getPlayer();
      host.spawnFloatingText(
        new THREE.Vector3(player.position.x, player.position.y + 2.2, player.position.z),
        0,
        'Rubber immune!',
        '#fde047',
        0.95,
      );
      particles.spawnBurst(
        new THREE.Vector3(player.position.x, player.position.y + 1.2, player.position.z),
        10,
        '#fde047',
        5,
        0.8,
      );
    },
    onPlayerHit: (dmg, isSeastone) => {
      const player = host.getPlayer();
      host.notePlayerHit(dmg, isSeastone);
      audio.playPlayerHurt();
      host.spawnFloatingText(
        new THREE.Vector3(player.position.x, player.position.y + 0.4, player.position.z),
        2.0,
        `-${dmg}`,
        isSeastone ? '#22d3ee' : '#ff595e',
        0.8,
      );
      if (isSeastone) {
        audio.playSeastone();
        host.showToast('SEASTONE! Gears 2-5 locked for 4s!', 1.3);
      }
      if (player.hp <= 0) {
        host.enterDefeat();
      }
    },
  };
}
