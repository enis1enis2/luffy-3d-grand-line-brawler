export interface ObstacleDef {
  id: string;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  kind: 'crate' | 'barrel' | 'pillar' | 'platform';
  walkable?: boolean;
}

export type EnemyKind =
  | 'marine_grunt'
  | 'shield_guard'
  | 'clown_pirate'
  | 'cannon_crew'
  | 'blade_assassin'
  | 'seastone_hunter'
  | 'fishman_brawler'
  | 'captain_brute'
  | 'marine_captain'
  | 'fishman_captain'
  | 'marine_vice_admiral'
  | 'storm_captain'
  | 'tidal_emperor';

export interface SpawnDef {
  id: string;
  x: number;
  y: number;
  z: number;
  kind: EnemyKind;
  /** Camp that owns this enemy. Undefined for bosses. */
  campId?: string;
}

export type IslandId = 1 | 2 | 3 | 4 | 5 | 6;
export type IslandTheme = 'dock' | 'marine_base' | 'cove' | 'sky' | 'storm' | 'final';

export interface Vec3Def {
  x: number;
  y?: number;
  z: number;
}

export interface CampDef {
  id: string;
  center: { x: number; y: number; z: number };
  radius: number;
  enemies: { kind: EnemyKind; offset: Vec3Def }[];
}

export interface BossArenaDef {
  center: { x: number; z: number };
  triggerRadius: number;
  gate: { x: number; z: number; width: number; rotation?: number };
  boss: { kind: EnemyKind; offset: Vec3Def };
}

export interface DockDef {
  position: { x: number; y: number; z: number };
  shipStop: { x: number; y: number; z: number };
  shipHeading: number;
}

export interface LevelData {
  name: string;
  theme?: IslandTheme;
  hazard?: 'water' | 'none';
  size?: number;
  arenaRadius: number;
  floorY: number;
  playerSpawn: { x: number; y: number; z: number };
  dock?: DockDef;
  camps?: CampDef[];
  bossArena?: BossArenaDef;
  obstacles: ObstacleDef[];
  enemySpawns: SpawnDef[];
  hardEnemySpawns?: SpawnDef[];
}

export type EnemyState =
  | 'IDLE'
  | 'ALERTED'
  | 'CHASE'
  | 'WINDUP'
  | 'ATTACK'
  | 'RECOVER'
  | 'RETURN'
  | 'STAGGER'
  | 'DEFEATED';

export type AttackKind = 'pistol' | 'gatling' | 'bazooka';

export type GearLevel = 1 | 2 | 3 | 4 | 5;
export type Gear4Stance = 'bounce' | 'snake' | 'tank';

export type DamageElement =
  | 'physical'
  | 'blunt'
  | 'blade'
  | 'bullet'
  | 'seastone'
  | 'lightning'
  | 'wind'
  | 'water';

export interface ActiveAttackHit {
  kind: AttackKind;
  start: { x: number; y: number; z: number };
  tip: { x: number; y: number; z: number };
  radius: number;
  damage: number;
  knockback: number;
  breaksShield: boolean;
  isGear5: boolean;
  gear: GearLevel;
  hitStop: number;
  attackId: number;
}
