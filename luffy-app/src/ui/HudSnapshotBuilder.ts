import type { EnemyState, Gear4Stance, GearLevel, IslandId } from '../core/types';
import type { Enemy } from '../entities/Enemy';
import type { Player } from '../entities/Player';
import { MAX_LEVEL } from '../systems/Progression';
import type { QualityLevel, QualitySetting } from '../systems/Quality';
import type { AdventureLog, AudioSettings } from '../systems/SaveStore';
import type {
  Difficulty,
  FloatingTextItem,
  HudPanel,
  HudSnapshot,
  MinimapData,
  OverheadBarItem,
  ScreenMode,
  StoryCard,
  WantedRematch,
} from './HUD';

export interface HudSnapshotInput {
  screen: ScreenMode;
  panel: HudPanel;
  storyCard: StoryCard | null;
  rematch: WantedRematch | null;
  adventureLog: AdventureLog;
  audioSettings: AudioSettings;
  difficulty: Difficulty;
  island: IslandId;
  clearedIslands: IslandId[];
  player: Player;
  comboCount: number;
  comboRank: string;
  koCount: number;
  level: number;
  xpTotal: number;
  xpIntoLevel: number;
  xpNeed: number;
  unlockedGear: GearLevel;
  bounty: number;
  campsCleared: number;
  campsTotal: number;
  objectiveText: string;
  rushTimeRemaining: number;
  edgeArrowAngle: number | null;
  minimap: MinimapData;
  enemiesAlive: number;
  enemiesTotal: number;
  locked: boolean;
  target: Enemy | null;
  activeBoss: {
    displayName: string;
    hp: number;
    maxHp: number;
    phase: 1 | 2 | 3;
    vulnerable: boolean;
  } | null;
  bossActive: boolean;
  bossNeedsGear5: boolean;
  enemyScreenX: number;
  enemyScreenY: number;
  enemyOnScreen: boolean;
  overheadBars: OverheadBarItem[];
  floatingTexts: FloatingTextItem[];
  pointerLocked: boolean;
  muted: boolean;
  message: string | null;
  bestScore: number;
  reduceMotion: boolean;
  qualitySetting: QualitySetting;
  qualityEffective: QualityLevel;
  waterActive: boolean;
  waterTimer: number;
  waterMax: number;
}

/** Map current game/player state into the HUD's render model. */
export function buildHudSnapshot(input: HudSnapshotInput): HudSnapshot {
  const { player, activeBoss, target } = input;
  return {
    screen: input.screen,
    panel: input.panel,
    storyCard: input.storyCard,
    rematch: input.rematch,
    adventureLog: input.adventureLog,
    audioSettings: input.audioSettings,
    difficulty: input.difficulty,
    island: input.island,
    clearedIslands: input.clearedIslands,
    hp: player.hp,
    maxHp: player.maxHp,
    stamina: player.stamina,
    maxStamina: player.maxStamina,
    haki: player.haki,
    maxHaki: player.maxHaki,
    pistolCdRatio: player.pistolCooldown / player.pistolMaxCooldown,
    gatlingCdRatio: player.gatlingCooldown / player.gatlingMaxCooldown,
    bazookaCdRatio: player.bazookaCooldown / player.bazookaMaxCooldown,
    balloonCdRatio: player.balloonCooldown / player.balloonMaxCooldown,
    hakiCdRatio: player.hakiCooldown / player.hakiMaxCooldown,
    gear: player.gear,
    gear4Stance: player.gear4Stance as Gear4Stance,
    gear4Timer: player.gear4Timer,
    gear5Timer: player.gear5Timer,
    gear5Awakened: player.isAwakenedGear5,
    gear3WeakTimer: player.gear3WeakTimer,
    seastoneLockTimer: player.seastoneLockTimer,
    tarnishedTimer: player.tarnishedTimer,
    gear5ExhaustTimer: player.gear5ExhaustTimer,
    gearSwitchTimer: player.gearSwitchTimer,
    armamentActive: player.armamentActive,
    combo: input.comboCount,
    comboRank: input.comboRank,
    koCount: input.koCount,
    level: input.level,
    xpTotal: input.xpTotal,
    xpIntoLevel: input.xpIntoLevel,
    xpNeed: input.xpNeed,
    levelProgress:
      input.level >= MAX_LEVEL
        ? 1
        : input.xpNeed > 0
          ? input.xpIntoLevel / input.xpNeed
          : 0,
    unlockedGear: input.unlockedGear,
    bounty: input.bounty,
    campsCleared: input.campsCleared,
    campsTotal: input.campsTotal,
    objectiveText: input.objectiveText,
    rushTimeRemaining: input.rushTimeRemaining,
    edgeArrowAngle: input.edgeArrowAngle,
    minimap: input.minimap,
    enemiesAlive: input.enemiesAlive,
    enemiesTotal: input.enemiesTotal,
    locked: input.locked,
    targetName: target?.displayName ?? 'NONE',
    targetAlive: target?.alive ?? false,
    targetHp: target?.hp ?? 0,
    targetMaxHp: target?.maxHp ?? 100,
    targetState: (target?.state ?? 'DEFEATED') as EnemyState,
    bossActive: input.bossActive,
    bossName: activeBoss?.displayName ?? 'BOSS',
    bossHp: activeBoss?.hp ?? 0,
    bossMaxHp: activeBoss?.maxHp ?? 360,
    bossPhase: activeBoss?.phase ?? 1,
    bossVulnerable: activeBoss?.vulnerable ?? false,
    bossNeedsGear5: input.bossNeedsGear5,
    enemyScreenX: input.enemyScreenX,
    enemyScreenY: input.enemyScreenY,
    enemyOnScreen: input.enemyOnScreen,
    overheadBars: input.overheadBars,
    floatingTexts: input.floatingTexts,
    pointerLocked: input.pointerLocked,
    muted: input.muted,
    message: input.message,
    bestScore: input.bestScore,
    reduceMotion: input.reduceMotion,
    qualitySetting: input.qualitySetting,
    qualityEffective: input.qualityEffective,
    hurtFlash: player.hurtFlashRatio,
    waterActive: input.waterActive,
    waterTimer: input.waterTimer,
    waterMax: input.waterMax,
  };
}
