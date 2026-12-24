import type { IslandId } from '../core/types';
import { bountyForXp, migrateProgress, STARTING_BOUNTY, xpForLevel } from './Progression';
import { isQualitySetting, type QualitySetting } from './Quality';

const BEST_SCORE_KEY = 'luffy_3d_best_ko';
const CLEARED_KEY = 'luffy_3d_cleared_islands';
const PROGRESS_KEY = 'luffy_3d_progress';
const REDUCE_MOTION_KEY = 'luffy_3d_reduce_motion';
const QUALITY_KEY = 'luffy_3d_quality';
const ORDERS_KEY = 'luffy_3d_orders_seen';
const AUDIO_KEY = 'luffy_3d_audio';
const LOG_KEY = 'luffy_3d_log';

const ALL_ISLANDS: readonly IslandId[] = [1, 2, 3, 4, 5, 6];
export const SAVE_VERSION = 2;

export interface ProgressRecord {
  totalKos: number;
  xpTotal: number;
  xpIntoLevel: number;
  powerLevel: number;
  xpNeed: number;
  bounty: number;
  bossGear5Awakened: boolean;
}

export interface BossRecord {
  timeSeconds: number;
  combo: number;
  noHit: boolean;
  rank: 'C' | 'B' | 'A' | 'S';
  bountyBonus: number;
  wins: number;
}

export interface AdventureLog {
  bossRecords: Partial<Record<IslandId, BossRecord>>;
  bestCombo: number;
  bestTimeSeconds: number | null;
  rematchWins: number;
  rushClears: number;
  /** True once the first-time "Devil Fruit users can't swim" warning has been shown. */
  waterHintSeen: boolean;
}

export interface AudioSettings {
  muted: boolean;
  music: boolean;
  sfx: boolean;
}

export interface SaveExport {
  version: number;
  progress: ProgressRecord;
  clearedIslands: IslandId[];
  bestScore: number;
  reduceMotion: boolean;
  quality: QualitySetting;
  audio: AudioSettings;
  ordersSeen: boolean;
  log: AdventureLog;
}

export function emptyAdventureLog(): AdventureLog {
  return {
    bossRecords: {},
    bestCombo: 0,
    bestTimeSeconds: null,
    rematchWins: 0,
    rushClears: 0,
    waterHintSeen: false,
  };
}

export function defaultAudioSettings(): AudioSettings {
  return { muted: false, music: true, sfx: true };
}

function positiveNumber(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function sanitizeRank(value: unknown): BossRecord['rank'] {
  return value === 'S' || value === 'A' || value === 'B' ? value : 'C';
}

function sanitizeBossRecord(value: unknown): BossRecord | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<BossRecord>;
  const timeSeconds = positiveNumber(raw.timeSeconds);
  const combo = positiveNumber(raw.combo);
  if (timeSeconds <= 0 && combo <= 0 && positiveNumber(raw.wins) <= 0) return null;
  return {
    timeSeconds,
    combo: Math.floor(combo),
    noHit: raw.noHit === true,
    rank: sanitizeRank(raw.rank),
    bountyBonus: Math.floor(positiveNumber(raw.bountyBonus)),
    wins: Math.floor(positiveNumber(raw.wins)),
  };
}

export function loadBestScore(): number {
  try {
    return Number(localStorage.getItem(BEST_SCORE_KEY) ?? '0') || 0;
  } catch {
    return 0;
  }
}

/** Store a new best K.O. score when the current run beats it; returns the current best. */
export function saveBestScore(currentBest: number, koCount: number): number {
  if (koCount <= currentBest) return currentBest;
  try {
    localStorage.setItem(BEST_SCORE_KEY, String(koCount));
  } catch {
    // Ignore storage errors
  }
  return koCount;
}

export function loadClearedIslands(): IslandId[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(CLEARED_KEY) ?? '[]');
    if (Array.isArray(raw)) {
      return ALL_ISLANDS.filter((id) => raw.includes(id));
    }
  } catch {
    // Ignore corrupted save data
  }
  return [];
}

/** Add an island to the cleared list and persist it; returns the same array if already present. */
export function markClearedIsland(current: IslandId[], island: IslandId): IslandId[] {
  if (current.includes(island)) return current;
  const next = [...current, island];
  try {
    localStorage.setItem(CLEARED_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function loadReduceMotion(): boolean {
  try {
    return localStorage.getItem(REDUCE_MOTION_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveReduceMotion(enabled: boolean): void {
  try {
    localStorage.setItem(REDUCE_MOTION_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

export function loadQualitySetting(): QualitySetting {
  try {
    const raw = localStorage.getItem(QUALITY_KEY);
    return isQualitySetting(raw) ? raw : 'auto';
  } catch {
    return 'auto';
  }
}

export function saveQualitySetting(setting: QualitySetting): void {
  try {
    localStorage.setItem(QUALITY_KEY, setting);
  } catch {
    // Ignore storage errors
  }
}

export function loadOrdersSeen(): boolean {
  try {
    return localStorage.getItem(ORDERS_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveOrdersSeen(seen: boolean): void {
  try {
    localStorage.setItem(ORDERS_KEY, seen ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

export function loadAudioSettings(): AudioSettings {
  const fallback = defaultAudioSettings();
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(AUDIO_KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return fallback;
    const value = raw as Partial<AudioSettings>;
    return {
      muted: value.muted === true,
      music: value.music !== false,
      sfx: value.sfx !== false,
    };
  } catch {
    return fallback;
  }
}

export function saveAudioSettings(settings: AudioSettings): void {
  try {
    localStorage.setItem(AUDIO_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export function loadAdventureLog(): AdventureLog {
  const fallback = emptyAdventureLog();
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(LOG_KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return fallback;
    const value = raw as Partial<AdventureLog>;
    const records: AdventureLog['bossRecords'] = {};
    const source = value.bossRecords ?? {};
    for (const island of ALL_ISLANDS) {
      const record = sanitizeBossRecord((source as Partial<Record<IslandId, unknown>>)[island]);
      if (record) records[island] = record;
    }
    const bestTime = positiveNumber(value.bestTimeSeconds);
    return {
      bossRecords: records,
      bestCombo: Math.floor(positiveNumber(value.bestCombo)),
      bestTimeSeconds: bestTime > 0 ? bestTime : null,
      rematchWins: Math.floor(positiveNumber(value.rematchWins)),
      rushClears: Math.floor(positiveNumber(value.rushClears)),
      waterHintSeen: value.waterHintSeen === true,
    };
  } catch {
    return fallback;
  }
}

export function saveAdventureLog(log: AdventureLog): void {
  try {
    localStorage.setItem(LOG_KEY, JSON.stringify(log));
  } catch {
    // Ignore storage errors
  }
}

export function loadProgressRecord(): ProgressRecord {
  try {
    const rawText = localStorage.getItem(PROGRESS_KEY);
    const raw: unknown = rawText ? JSON.parse(rawText) : {};
    const migrated = migrateProgress(raw);
    const legacyKos = Number((raw as { totalKos?: unknown })?.totalKos ?? 0);
    const storedBounty = Number((raw as { bounty?: unknown })?.bounty);
    const bounty =
      Number.isFinite(storedBounty) && storedBounty >= STARTING_BOUNTY
        ? Math.floor(storedBounty)
        : bountyForXp(migrated.xpTotal);
    return {
      totalKos: Number.isFinite(legacyKos) && legacyKos > 0 ? Math.floor(legacyKos) : 0,
      xpTotal: migrated.xpTotal,
      xpIntoLevel: migrated.xpIntoLevel,
      powerLevel: migrated.level,
      xpNeed: xpForLevel(migrated.level),
      bounty,
      bossGear5Awakened: migrated.bossGear5Awakened,
    };
  } catch {
    return {
      totalKos: 0,
      xpTotal: 0,
      xpIntoLevel: 0,
      powerLevel: 1,
      xpNeed: xpForLevel(1),
      bounty: STARTING_BOUNTY,
      bossGear5Awakened: false,
    };
  }
}

export function saveProgressRecord(record: ProgressRecord): void {
  try {
    localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({
        totalKos: record.totalKos,
        xpTotal: record.xpTotal,
        xpIntoLevel: record.xpIntoLevel,
        level: record.powerLevel,
        bounty: record.bounty,
        bossGear5Awakened: record.bossGear5Awakened,
      }),
    );
  } catch {
    // Ignore storage errors
  }
}

export function exportSave(): string {
  const data: SaveExport = {
    version: SAVE_VERSION,
    progress: loadProgressRecord(),
    clearedIslands: loadClearedIslands(),
    bestScore: loadBestScore(),
    reduceMotion: loadReduceMotion(),
    quality: loadQualitySetting(),
    audio: loadAudioSettings(),
    ordersSeen: loadOrdersSeen(),
    log: loadAdventureLog(),
  };
  return JSON.stringify(data, null, 2);
}

/** Import a full save payload. Returns the restored data, or null for invalid input. */
export function importSave(text: string): SaveExport | null {
  try {
    const raw: unknown = JSON.parse(text);
    if (!raw || typeof raw !== 'object') return null;
    const value = raw as Partial<SaveExport>;
    if (typeof value.version !== 'number' || value.version > SAVE_VERSION) return null;
    if (!value.progress || !Array.isArray(value.clearedIslands)) return null;
    const progress = value.progress;
    const xpTotalFinite = Number.isFinite(progress.xpTotal);
    const totalKosFinite = Number.isFinite(progress.totalKos);
    if (!xpTotalFinite && !totalKosFinite) return null;
    // Reconcile level and into-level XP from total XP (or legacy totalKos) so imported saves survive reload.
    const migrated = migrateProgress({
      ...(xpTotalFinite ? { xpTotal: Math.floor(progress.xpTotal) } : {}),
      totalKos: totalKosFinite ? Math.floor(progress.totalKos) : 0,
      bossGear5Awakened: progress.bossGear5Awakened === true,
    });
    const powerLevel = migrated.level;
    const xpNeed = xpForLevel(powerLevel);

    const data: SaveExport = {
      version: SAVE_VERSION,
      progress: {
        totalKos: Math.floor(positiveNumber(progress.totalKos)),
        xpTotal: migrated.xpTotal,
        xpIntoLevel: migrated.xpIntoLevel,
        powerLevel,
        xpNeed,
        bounty: Math.max(
          STARTING_BOUNTY,
          Math.floor(positiveNumber(progress.bounty, STARTING_BOUNTY)),
        ),
        bossGear5Awakened: migrated.bossGear5Awakened,
      },
      clearedIslands: ALL_ISLANDS.filter((id) => value.clearedIslands!.includes(id)),
      bestScore: Math.floor(positiveNumber(value.bestScore)),
      reduceMotion: value.reduceMotion === true,
      quality: isQualitySetting(value.quality) ? value.quality : 'auto',
      audio: {
        muted: value.audio?.muted === true,
        music: value.audio?.music !== false,
        sfx: value.audio?.sfx !== false,
      },
      ordersSeen: value.ordersSeen === true,
      log: emptyAdventureLog(),
    };
    const importedLog = value.log;
    if (importedLog && typeof importedLog === 'object') {
      const records: AdventureLog['bossRecords'] = {};
      for (const island of ALL_ISLANDS) {
        const record = sanitizeBossRecord(importedLog.bossRecords?.[island]);
        if (record) records[island] = record;
      }
      const bestTime = positiveNumber(importedLog.bestTimeSeconds);
      data.log = {
        bossRecords: records,
        bestCombo: Math.floor(positiveNumber(importedLog.bestCombo)),
        bestTimeSeconds: bestTime > 0 ? bestTime : null,
        rematchWins: Math.floor(positiveNumber(importedLog.rematchWins)),
        rushClears: Math.floor(positiveNumber(importedLog.rushClears)),
        waterHintSeen: importedLog.waterHintSeen === true,
      };
    }

    saveProgressRecord(data.progress);
    try {
      localStorage.setItem(CLEARED_KEY, JSON.stringify(data.clearedIslands));
      localStorage.setItem(BEST_SCORE_KEY, String(data.bestScore));
      localStorage.setItem(REDUCE_MOTION_KEY, data.reduceMotion ? '1' : '0');
      localStorage.setItem(QUALITY_KEY, data.quality);
      localStorage.setItem(ORDERS_KEY, data.ordersSeen ? '1' : '0');
      localStorage.setItem(AUDIO_KEY, JSON.stringify(data.audio));
    } catch {
      // Ignore storage errors
    }
    saveAdventureLog(data.log);
    return data;
  } catch {
    return null;
  }
}

/** Clear every save key owned by this game; callers rebuild in-memory state afterwards. */
export function resetSave(): void {
  for (const key of [
    BEST_SCORE_KEY,
    CLEARED_KEY,
    PROGRESS_KEY,
    REDUCE_MOTION_KEY,
    QUALITY_KEY,
    ORDERS_KEY,
    AUDIO_KEY,
    LOG_KEY,
  ]) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }
}
