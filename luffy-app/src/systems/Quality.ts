export type QualityLevel = 'high' | 'medium' | 'low';
export type QualitySetting = 'auto' | QualityLevel;

export interface QualityProfile {
  /** Max device pixel ratio for the WebGL canvas. Lower values reduce resolution. */
  pixelRatioCap: number;
  shadows: boolean;
  shadowMapSize: number;
  /** Multiplier for spawned visual effects such as particle bursts. */
  particleScale: number;
}

export const QUALITY_PROFILES: Record<QualityLevel, QualityProfile> = {
  high: { pixelRatioCap: 2, shadows: true, shadowMapSize: 2048, particleScale: 1 },
  medium: { pixelRatioCap: 1.25, shadows: true, shadowMapSize: 1024, particleScale: 0.55 },
  low: { pixelRatioCap: 0.75, shadows: false, shadowMapSize: 0, particleScale: 0.25 },
};

const QUALITY_CYCLE: readonly QualitySetting[] = ['auto', 'high', 'medium', 'low'];

export function isQualityLevel(value: unknown): value is QualityLevel {
  return value === 'high' || value === 'medium' || value === 'low';
}

export function isQualitySetting(value: unknown): value is QualitySetting {
  return value === 'auto' || isQualityLevel(value);
}

/** Pick a starting level from device hints. Adaptive auto mode can lower it further at runtime. */
export function detectAutoQuality(): QualityLevel {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = nav.hardwareConcurrency || 4;
  const memory = nav.deviceMemory ?? 4;
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  if (cores <= 2 || memory <= 2) return 'low';
  if (coarsePointer || cores <= 4 || memory <= 4) return 'medium';
  return 'high';
}

export function resolveQualityLevel(setting: QualitySetting): QualityLevel {
  return setting === 'auto' ? detectAutoQuality() : setting;
}

export function nextQualitySetting(current: QualitySetting): QualitySetting {
  const index = QUALITY_CYCLE.indexOf(current);
  return QUALITY_CYCLE[(index + 1) % QUALITY_CYCLE.length];
}

export function qualitySettingLabel(setting: QualitySetting, effective: QualityLevel): string {
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  return setting === 'auto' ? `Auto (${cap(effective)})` : cap(setting);
}
