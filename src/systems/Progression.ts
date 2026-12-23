import type { EnemyKind, GearLevel } from '../core/types';

export const MAX_LEVEL = 10;
export const STARTING_BOUNTY = 30_000_000;
export const BOUNTY_PER_XP = 10_000;
export const CONQUEROR_WILLPOWER_THRESHOLD = 30;

export const ENEMY_XP: Record<EnemyKind, number> = {
  marine_grunt: 10,
  clown_pirate: 14,
  shield_guard: 18,
  cannon_crew: 20,
  fishman_brawler: 22,
  blade_assassin: 24,
  seastone_hunter: 28,
  // Bosses: base values per island (captain_brute, marine_captain, fishman_captain,
  // marine_vice_admiral, storm_captain, tidal_emperor).
  captain_brute: 150,
  marine_captain: 200,
  fishman_captain: 250,
  marine_vice_admiral: 300,
  storm_captain: 350,
  tidal_emperor: 500,
};

/**
 * Enemy tier for the anti-farm rule `max(0.4, 1 - 0.1 * (level - tier))`.
 * Tier 1: Marine Grunt, Shield Guard, Clown Pirate, Cannon Crew, Captain Brute
 * Tier 2: Fishman Brawler, Blade Assassin, Marine Captain
 * Tier 3: Seastone Hunter, Fishman Captain
 * Tier 4: Marine Vice Admiral
 * Tier 5: Storm Captain
 * Tier 6: Tidal Emperor
 */
export const ENEMY_TIER: Record<EnemyKind, number> = {
  marine_grunt: 1,
  clown_pirate: 1,
  shield_guard: 1,
  cannon_crew: 1,
  fishman_brawler: 2,
  blade_assassin: 2,
  seastone_hunter: 3,
  captain_brute: 1,
  marine_captain: 2,
  fishman_captain: 3,
  marine_vice_admiral: 4,
  storm_captain: 5,
  tidal_emperor: 6,
};

export const ENEMY_COLOR: Record<EnemyKind, string> = {
  marine_grunt: '#e2e8f0',
  shield_guard: '#93c5fd',
  clown_pirate: '#fb7185',
  cannon_crew: '#fbbf24',
  fishman_brawler: '#22d3ee',
  blade_assassin: '#a78bfa',
  seastone_hunter: '#2dd4bf',
  captain_brute: '#fb923c',
  marine_captain: '#60a5fa',
  fishman_captain: '#38bdf8',
  marine_vice_admiral: '#818cf8',
  storm_captain: '#fde047',
  tidal_emperor: '#f87171',
};

// DECISION: level curve 40L + 10L^2, cap 10; XP bonus modifiers stack additively before combo/anti-farm.
/** XP required to go from level L to L+1: 40L + 10L^2. */
export function xpForLevel(level: number): number {
  return 40 * level + 10 * level * level;
}

export function gearUnlockLevel(gear: GearLevel): number {
  switch (gear) {
    case 2:
      return 2;
    case 3:
      return 4;
    case 4:
      return 6;
    case 5:
      return 8;
    default:
      return 1;
  }
}

export function maxGearForLevel(level: number): GearLevel {
  if (level >= 8) return 5;
  if (level >= 6) return 4;
  if (level >= 4) return 3;
  if (level >= 2) return 2;
  return 1;
}

export function gearLabel(gear: GearLevel): string {
  switch (gear) {
    case 2:
      return 'Gear 2 (Speed)';
    case 3:
      return 'Gear 3 (Giant Smash)';
    case 4:
      return 'Gear 4 (Bounce / Snake / Tank)';
    case 5:
      return 'Gear 5 (Cartoon)';
    default:
      return 'Gear 1';
  }
}

// DECISION: bounty starts at 30,000,000 and grows by 10,000 per total XP, shown as a Wanted Poster.
export function bountyForXp(totalXp: number): number {
  return STARTING_BOUNTY + Math.floor(totalXp) * BOUNTY_PER_XP;
}

export function formatBounty(amount: number): string {
  return `฿${Math.round(amount).toLocaleString('en-US')}`;
}

export interface XpGainInput {
  kind: EnemyKind;
  playerLevel: number;
  comboRank: string;
  perfectDodge: boolean;
  reflected: boolean;
  sneak: boolean;
  conquerorKo?: boolean;
}

export interface XpGainBreakdown {
  base: number;
  comboMult: number;
  bonusMult: number;
  antiFarm: number;
  final: number;
}

/**
 * Combo rank multipliers match the combo system thresholds in Game.getComboRank():
 * 0-9 hits = C (x1.0), 10-19 = B (x1.1), 20-29 = A (x1.25), 30+ = S (x1.5).
 */
export function computeXpGain(input: XpGainInput): XpGainBreakdown {
  const base = ENEMY_XP[input.kind] ?? 10;
  const tier = ENEMY_TIER[input.kind] ?? 1;
  const comboMult = input.comboRank === 'S' ? 1.5 : input.comboRank === 'A' ? 1.25 : input.comboRank === 'B' ? 1.1 : 1.0;
  const bonusMult = 1 + (input.perfectDodge ? 0.25 : 0) + (input.reflected ? 0.5 : 0) + (input.sneak ? 0.25 : 0);
  const antiFarm = Math.max(0.4, 1 - 0.1 * (input.playerLevel - tier));
  const final = Math.max(1, Math.round(base * comboMult * bonusMult * antiFarm));
  return { base, comboMult, bonusMult, antiFarm, final };
}

export interface MigratedProgress {
  xpTotal: number;
  xpIntoLevel: number;
  level: number;
  bossGear5Awakened: boolean;
}

// DECISION: legacy { totalKos } saves migrate at 10 XP per old K.O. (conservative) inside try/catch.
/** Convert old totalKos-only saves conservatively, and never throw on bad data. */
export function migrateProgress(raw: unknown): MigratedProgress {
  const out: MigratedProgress = { xpTotal: 0, xpIntoLevel: 0, level: 1, bossGear5Awakened: false };
  if (!raw || typeof raw !== 'object') return out;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.xpTotal === 'number' && Number.isFinite(rec.xpTotal) && rec.xpTotal >= 0) {
    out.xpTotal = Math.floor(rec.xpTotal);
  } else if (typeof rec.totalKos === 'number' && Number.isFinite(rec.totalKos) && rec.totalKos > 0) {
    // Legacy save: conservative 10 XP per old K.O.
    out.xpTotal = Math.floor(rec.totalKos) * 10;
  }
  out.bossGear5Awakened = rec.bossGear5Awakened === true;
  let level = 1;
  let into = out.xpTotal;
  while (level < MAX_LEVEL && into >= xpForLevel(level)) {
    into -= xpForLevel(level);
    level += 1;
  }
  out.level = level;
  out.xpIntoLevel = level >= MAX_LEVEL ? xpForLevel(MAX_LEVEL) : into;
  return out;
}
