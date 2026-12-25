import type { EnemyState, Gear4Stance, GearLevel, IslandId } from '../core/types';
import { ISLAND_LORE } from '../systems/IslandLore';
import { MOVE_CATALOG, type MoveGroup } from '../systems/MoveCatalog';
import type { AdventureLog, AudioSettings } from '../systems/SaveStore';
import { formatBounty, gearUnlockLevel } from '../systems/Progression';
import {
  qualitySettingLabel,
  type QualityLevel,
  type QualitySetting,
} from '../systems/Quality';

export type ScreenMode = 'TITLE' | 'PLAYING' | 'PAUSED' | 'VICTORY' | 'DEFEAT' | 'VOYAGE';
export type Difficulty = 'normal' | 'hard';
export type HudPanel = null | 'orders' | 'log' | 'settings' | 'briefing' | 'wanted';

export interface FloatingTextItem {
  id: number;
  text: string;
  color: string;
  x: number;
  y: number;
  opacity: number;
  scale: number;
}

export interface OverheadBarItem {
  id: string;
  x: number;
  y: number;
  ratio: number;
  isBoss: boolean;
}

export interface MinimapCamp {
  id: string;
  x: number;
  z: number;
  radius: number;
  state: 'idle' | 'alerted' | 'cleared';
}

export interface MinimapData {
  size: number;
  dock: { x: number; z: number };
  player: { x: number; z: number };
  camps: MinimapCamp[];
  boss: { x: number; z: number; name: string; active: boolean; defeated: boolean } | null;
  objective: { x: number; z: number; label: string } | null;
}

export interface StoryCard {
  kind: 'briefing';
  island: IslandId;
  title: string;
  message: string;
}

export interface WantedRematch {
  island: IslandId;
  bossName: string;
  epithet: string;
  bountyBonus: number;
  record: AdventureLog['bossRecords'][IslandId];
  rushAvailable: boolean;
}

export interface HudCallbacks {
  onStartIsland: (island: IslandId) => void;
  onSetDifficulty: (d: Difficulty) => void;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
  onToggleTouch: () => void;
  onSetReduceMotion: (enabled: boolean) => void;
  onCycleQuality: () => void;
  onRescue: () => void;
  onOpenOrders: () => void;
  onClosePanel: () => void;
  onOpenLog: () => void;
  onOpenSettings: () => void;
  onAudioToggle: (channel: 'muted' | 'music' | 'sfx') => void;
  onExportSave: () => void;
  onImportSave: (text: string) => void;
  onResetSave: () => void;
  onBriefingContinue: () => void;
  onStartRematch: (island: IslandId, rush: boolean) => void;
  onOpenWanted: () => void;
  onSubmitCode: (code: string) => void;
  onOpenMultiplayer: (code: string, mode: string) => void;
}

export interface HudSnapshot {
  screen: ScreenMode;
  panel: HudPanel;
  storyCard: StoryCard | null;
  rematch: WantedRematch | null;
  adventureLog: AdventureLog;
  audioSettings: AudioSettings;
  difficulty: Difficulty;
  island: IslandId;
  clearedIslands: IslandId[];
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  haki: number;
  maxHaki: number;
  pistolCdRatio: number;
  gatlingCdRatio: number;
  bazookaCdRatio: number;
  balloonCdRatio: number;
  hakiCdRatio: number;
  gear: GearLevel;
  gear4Stance: Gear4Stance;
  gear4Timer: number;
  gear5Timer: number;
  gear5Awakened: boolean;
  gear3WeakTimer: number;
  seastoneLockTimer: number;
  tarnishedTimer: number;
  gear5ExhaustTimer: number;
  gearSwitchTimer: number;
  armamentActive: boolean;
  combo: number;
  comboRank: string;
  koCount: number;
  level: number;
  xpTotal: number;
  xpIntoLevel: number;
  xpNeed: number;
  levelProgress: number;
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
  targetName: string;
  targetAlive: boolean;
  targetHp: number;
  targetMaxHp: number;
  targetState: EnemyState;
  bossActive: boolean;
  bossName: string;
  bossHp: number;
  bossMaxHp: number;
  bossPhase: 1 | 2 | 3;
  bossVulnerable: boolean;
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
  hurtFlash: number;
  waterActive: boolean;
  waterTimer: number;
  waterMax: number;
}

const ISLAND_LABELS: Record<IslandId, string> = {
  1: 'Village Dock',
  2: 'Marine Base',
  3: 'Underwater Cove',
  4: 'Sky Ruins',
  5: 'Storm Fort',
  6: 'Final Arena',
};

function moveRows(group: MoveGroup): string {
  return MOVE_CATALOG.filter((m) => m.group === group)
    .map(
      (m) =>
        `<li><span class="move-key">${m.input}</span><span class="move-name">${m.name}</span><span class="move-desc">${m.description}</span></li>`,
    )
    .join('');
}

function recordSummary(record: AdventureLog['bossRecords'][IslandId]): string {
  if (!record) return 'NO RECORD';
  return `${record.rank} RANK · ${record.timeSeconds.toFixed(1)}s · ${record.combo} HIT${record.noHit ? ' · NO HIT' : ''}`;
}

export class HUD {
  private readonly root: HTMLElement;
  private readonly islandTag: HTMLElement;
  private readonly hpFill: HTMLElement;
  private readonly staminaFill: HTMLElement;
  private readonly hakiFill: HTMLElement;
  private readonly koValue: HTMLElement;
  private readonly stageLabel: HTMLElement;
  private readonly objectiveEl: HTMLElement;
  private readonly comboBox: HTMLElement;
  private readonly comboCountEl: HTMLElement;
  private readonly comboRankEl: HTMLElement;
  private readonly enemyPanel: HTMLElement;
  private readonly enemyNameEl: HTMLElement;
  private readonly enemyHpFill: HTMLElement;
  private readonly enemyStateBadge: HTMLElement;
  private readonly bossBar: HTMLElement;
  private readonly bossNameEl: HTMLElement;
  private readonly bossFill: HTMLElement;
  private readonly bossPhaseEl: HTMLElement;
  private readonly gearTagEl: HTMLElement;
  private readonly armTagEl: HTMLElement;
  private readonly levelTagEl: HTMLElement;
  private readonly levelBarEl: HTMLElement;
  private readonly progressEl: HTMLElement;
  private readonly lockReticle: HTMLElement;
  private readonly edgeArrowEl: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly hintEl: HTMLElement;
  private readonly bestEl: HTMLElement;
  private readonly minimapCanvas: HTMLCanvasElement;
  private readonly minimapCtx: CanvasRenderingContext2D | null;
  private readonly overheadLayer: HTMLElement;
  private readonly floatLayer: HTMLElement;
  private readonly vignette: HTMLElement;
  private readonly waterPrompt: HTMLElement;
  private readonly waterTimerEl: HTMLElement;
  private readonly titleOverlay: HTMLElement;
  private readonly pauseOverlay: HTMLElement;
  private readonly endOverlay: HTMLElement;
  private readonly panelOverlay: HTMLElement;
  private readonly panelBody: HTMLElement;
  private readonly endTitle: HTMLElement;
  private readonly endSub: HTMLElement;
  private readonly endBountyEl: HTMLElement;
  private readonly cdPistol: HTMLElement;
  private readonly cdGatling: HTMLElement;
  private readonly cdBazooka: HTMLElement;
  private readonly cdBalloon: HTMLElement;
  private readonly cdHaki: HTMLElement;
  private readonly islandBtns = new Map<IslandId, HTMLButtonElement>();
  private readonly routeNodes: HTMLElement[] = [];
  private readonly routeClearedEls: HTMLElement[] = [];
  private readonly routeTargetEl: HTMLElement;
  private readonly routeShipEl: HTMLElement;
  private readonly reduceBtns: HTMLButtonElement[] = [];
  private readonly qualityBtns: HTMLButtonElement[] = [];
  private readonly diffNormalBtn: HTMLElement;
  private readonly diffHardBtn: HTMLElement;
  private readonly callbacks: HudCallbacks;
  private lastPanel: HudPanel = null;
  private lastSnapshot: HudSnapshot | null = null;
  private readonly overheadEls: HTMLElement[] = [];
  private readonly floatEls: HTMLElement[] = [];

  constructor(container: HTMLElement, cb: HudCallbacks) {
    this.callbacks = cb;
    this.root = document.createElement('div');
    this.root.className = 'hud';
    this.root.dataset.screen = 'TITLE';
    this.root.innerHTML = `
      <canvas class="minimap" data-minimap width="120" height="120"></canvas>
      <div class="island-tag" data-island-tag>ISLAND 1</div>
      <div class="vignette" data-vignette></div>
      <div class="overhead-layer" data-overhead></div>
      <div class="float-layer" data-floats></div>

      <div class="boss-bar" data-boss-bar>
        <div class="boss-name" data-boss-name>BOSS</div>
        <div class="bar"><div class="bar-fill boss" data-boss-hp></div></div>
        <div class="boss-phase" data-boss-phase>PHASE 1</div>
      </div>

      <div class="status-row">
        <div class="stat-chip hp"><span>HP</span><div class="bar"><div class="bar-fill" data-hp></div></div></div>
        <div class="stat-chip stam"><span>STAMINA</span><div class="bar"><div class="bar-fill" data-stamina></div></div></div>
        <div class="stat-chip haki"><span>HAKI</span><div class="bar"><div class="bar-fill" data-haki></div></div></div>
      </div>

      <div class="progress-row">
        <span class="level-tag" data-level>LV 1</span>
        <div class="level-bar"><div data-level-bar></div></div>
        <span class="gear-tag" data-gear>GEAR 1</span>
        <span class="arm-tag" data-arm>ARMAMENT OFF</span>
      </div>

      <div class="top-right">
        <div class="ko-box">K.O. <strong data-ko>0</strong></div>
        <button type="button" class="mini-btn" data-pause-btn>PAUSE</button>
        <button type="button" class="mini-btn" data-touch-btn>TOUCH</button>
      </div>

      <div class="stage-label" data-stage-label>CAMPS 0 / 0</div>
      <div class="objective" data-objective></div>

      <div class="cooldowns">
        <div class="cd" data-cd-pistol><div class="cd-fill"></div><span>J</span></div>
        <div class="cd" data-cd-gatling><div class="cd-fill"></div><span>K</span></div>
        <div class="cd" data-cd-bazooka><div class="cd-fill"></div><span>L</span></div>
        <div class="cd" data-cd-balloon><div class="cd-fill"></div><span>B</span></div>
        <div class="cd" data-cd-haki><div class="cd-fill"></div><span>E</span></div>
      </div>

      <div class="enemy-panel" data-enemy-panel>
        <div class="enemy-name" data-enemy-name>NO TARGET</div>
        <div class="bar"><div class="bar-fill enemy" data-enemy-hp></div></div>
        <div class="enemy-state" data-enemy-state>IDLE</div>
      </div>
      <div class="combo-box" data-combo-box>
        <span class="combo-rank" data-combo-rank>C</span>
        <span class="combo-count" data-combo-count>0 HIT</span>
      </div>

      <div class="lock-reticle" data-reticle>
        <div class="reticle-ring"></div>
      </div>

      <div class="edge-arrow" data-edge-arrow><div class="edge-arrow-tri"></div></div>

      <div class="toast" data-toast></div>

      <div class="water-prompt" data-water-prompt>
        <div class="water-title">DEVIL FRUIT WEAKNESS — SINKING!</div>
        <div class="water-timer"><span data-water-timer>3.0</span>s until the sea takes you</div>
        <button type="button" class="btn-primary" data-rescue-btn>RESCUE (X) — costs 10 HP</button>
      </div>

      <div class="menu-overlay" data-title-overlay>
        <div class="menu-card route-card">
          <h1>LUFFY 3D</h1>
          <p class="menu-sub">Follow the Log Pose. Clear each island's camps, defeat its boss, and sail onward.</p>
          <div class="diff-row">
            <button type="button" class="diff-btn" data-diff="normal">Normal</button>
            <button type="button" class="diff-btn" data-diff="hard">Hard</button>
            <button type="button" class="diff-btn" data-reduce-motion>Reduce Motion: OFF</button>
          </div>
          <button type="button" class="diff-btn quality-btn" data-quality>Quality: Auto</button>
          <div class="route-map" data-route-map>
            <div class="route-line"></div>
            <div class="route-ship" data-route-ship>⛵</div>
          </div>
          <div class="route-target" data-route-target>NEXT LOG POSE: ISLAND 1 — VILLAGE DOCK</div>
          <button type="button" class="btn-secondary" data-log-btn>Captain's Log</button>
          <button type="button" class="btn-secondary" data-orders-btn>Captain's Orders</button>
          <button type="button" class="btn-secondary" data-settings-btn>Ship Settings</button>
          <div class="menu-meta">Best K.O.: <span data-best>0</span></div>
          <div class="menu-meta" data-progress></div>
        </div>
      </div>

      <div class="menu-overlay" data-pause-overlay>
        <div class="menu-card">
          <h2>PAUSED</h2>
          <button type="button" class="btn-primary" data-resume>Resume</button>
          <button type="button" class="btn-secondary" data-pause-orders>Captain's Orders</button>
          <button type="button" class="btn-secondary" data-pause-log>Captain's Log</button>
          <button type="button" class="btn-secondary" data-pause-settings>Ship Settings</button>
          <button type="button" class="btn-secondary" data-pause-restart>Restart Island</button>
          <button type="button" class="btn-secondary" data-pause-touch>Toggle Touch Controls</button>
          <button type="button" class="btn-secondary" data-reduce-motion>Reduce Motion: OFF</button>
          <button type="button" class="btn-secondary quality-btn" data-quality>Quality: Auto</button>
          <button type="button" class="btn-ghost" data-pause-title>Title Menu</button>
        </div>
      </div>

      <div class="menu-overlay" data-end-overlay>
        <div class="menu-card">
          <h2 data-end-title>ISLAND CLEAR!</h2>
          <p class="menu-sub" data-end-sub>K.O.: 0</p>
          <div class="wanted-poster end-poster">
            <div class="wanted-head">WANTED</div>
            <div class="wanted-name">STRAW HAT LUFFY</div>
            <div class="wanted-label">DEAD OR ALIVE</div>
            <div class="wanted-bounty" data-end-bounty>฿30,000,000</div>
          </div>
          <button type="button" class="btn-secondary" data-wanted-btn>Wanted Board — Rematch</button>
          <button type="button" class="btn-secondary" data-end-restart>Play Again</button>
          <button type="button" class="btn-ghost" data-end-title-btn>Title Menu</button>
        </div>
      </div>

      <div class="menu-overlay story-overlay" data-panel-overlay>
        <div class="menu-card panel-card" data-panel-body></div>
      </div>

      <div class="hud-bottom">
        <div class="controls">
          <kbd>WASD</kbd> Move
          <kbd>J</kbd> Gum-Gum Pistol
          <kbd>K</kbd> Jet Gatling
          <kbd>L</kbd> Bazooka / Giant Smash
          <kbd>B</kbd> Balloon
          <kbd>E</kbd> Conqueror's Haki
          <kbd>V</kbd> Gear Finisher
          <kbd>H</kbd> Armament Hardening
          <kbd>F</kbd> Rocket
          <kbd>Shift</kbd> Dash
          <kbd>Space</kbd> Jump
          <kbd>1-5</kbd> Gears
          <kbd>G</kbd> Gear 4 Stance
          <kbd>Q</kbd> Lock-on
          <kbd>X</kbd> Rescue
          <kbd>P</kbd> Pause
        </div>
        <div class="hint" data-hint>Click canvas to capture mouse (or drag to orbit)</div>
      </div>
    `;

    container.appendChild(this.root);

    const codeBtn = document.createElement('button');
    codeBtn.type = 'button';
    codeBtn.textContent = 'CODE';
    codeBtn.style.cssText = 'position:fixed;bottom:12px;right:12px;z-index:30;padding:6px 10px;font-size:12px;cursor:pointer;';
    codeBtn.addEventListener('click', () => {
      const id = localStorage.getItem('luffy-device-id') || '';
      const code = window.prompt(`Your device ID: ${id}\n\nEnter cheat code:`);
      if (code) cb.onSubmitCode(code);
    });
    container.appendChild(codeBtn);

    const mpBtn = document.createElement('button');
    mpBtn.type = 'button';
    mpBtn.textContent = 'MP';
    mpBtn.style.cssText = 'position:fixed;bottom:12px;right:70px;z-index:30;padding:6px 10px;font-size:12px;cursor:pointer;';
    mpBtn.addEventListener('click', () => {
      const code = window.prompt('Enter room code (or blank to create):');
      if (!code) return;
      const mode = window.prompt('Mode: coop or pvp') || 'coop';
      cb.onOpenMultiplayer(code.trim().toUpperCase() || '', mode.trim().toLowerCase());
    });
    container.appendChild(mpBtn);

    this.islandTag = this.root.querySelector('[data-island-tag]')!;
    this.hpFill = this.root.querySelector('[data-hp]')!;
    this.staminaFill = this.root.querySelector('[data-stamina]')!;
    this.hakiFill = this.root.querySelector('[data-haki]')!;
    this.koValue = this.root.querySelector('[data-ko]')!;
    this.stageLabel = this.root.querySelector('[data-stage-label]')!;
    this.objectiveEl = this.root.querySelector('[data-objective]')!;
    this.comboBox = this.root.querySelector('[data-combo-box]')!;
    this.comboCountEl = this.root.querySelector('[data-combo-count]')!;
    this.comboRankEl = this.root.querySelector('[data-combo-rank]')!;
    this.enemyPanel = this.root.querySelector('[data-enemy-panel]')!;
    this.enemyNameEl = this.root.querySelector('[data-enemy-name]')!;
    this.enemyHpFill = this.root.querySelector('[data-enemy-hp]')!;
    this.enemyStateBadge = this.root.querySelector('[data-enemy-state]')!;
    this.bossBar = this.root.querySelector('[data-boss-bar]')!;
    this.bossNameEl = this.root.querySelector('[data-boss-name]')!;
    this.bossFill = this.root.querySelector('[data-boss-hp]')!;
    this.bossPhaseEl = this.root.querySelector('[data-boss-phase]')!;
    this.gearTagEl = this.root.querySelector('[data-gear]')!;
    this.armTagEl = this.root.querySelector('[data-arm]')!;
    this.levelTagEl = this.root.querySelector('[data-level]')!;
    this.levelBarEl = this.root.querySelector('[data-level-bar]')!;
    this.progressEl = this.root.querySelector('[data-progress]')!;
    this.lockReticle = this.root.querySelector('[data-reticle]')!;
    this.edgeArrowEl = this.root.querySelector('[data-edge-arrow]')!;
    this.toastEl = this.root.querySelector('[data-toast]')!;
    this.hintEl = this.root.querySelector('[data-hint]')!;
    this.bestEl = this.root.querySelector('[data-best]')!;
    this.routeTargetEl = this.root.querySelector('[data-route-target]')!;
    this.routeShipEl = this.root.querySelector('[data-route-ship]')!;
    this.minimapCanvas = this.root.querySelector('[data-minimap]') as HTMLCanvasElement;
    this.minimapCtx = this.minimapCanvas.getContext('2d');
    this.waterPrompt = this.root.querySelector('[data-water-prompt]')!;
    this.waterTimerEl = this.root.querySelector('[data-water-timer]')!;
    this.overheadLayer = this.root.querySelector('[data-overhead]')!;
    this.floatLayer = this.root.querySelector('[data-floats]')!;
    this.vignette = this.root.querySelector('[data-vignette]')!;

    this.titleOverlay = this.root.querySelector('[data-title-overlay]')!;
    this.pauseOverlay = this.root.querySelector('[data-pause-overlay]')!;
    this.endOverlay = this.root.querySelector('[data-end-overlay]')!;
    this.panelOverlay = this.root.querySelector('[data-panel-overlay]')!;
    this.panelBody = this.root.querySelector('[data-panel-body]')!;
    this.endTitle = this.root.querySelector('[data-end-title]')!;
    this.endSub = this.root.querySelector('[data-end-sub]')!;
    this.endBountyEl = this.root.querySelector('[data-end-bounty]')!;
    this.cdPistol = this.root.querySelector('[data-cd-pistol] .cd-fill')!;
    this.cdGatling = this.root.querySelector('[data-cd-gatling] .cd-fill')!;
    this.cdBazooka = this.root.querySelector('[data-cd-bazooka] .cd-fill')!;
    this.cdBalloon = this.root.querySelector('[data-cd-balloon] .cd-fill')!;
    this.cdHaki = this.root.querySelector('[data-cd-haki] .cd-fill')!;
    this.diffNormalBtn = this.root.querySelector('[data-diff="normal"]')!;
    this.diffHardBtn = this.root.querySelector('[data-diff="hard"]')!;

    this.diffNormalBtn.addEventListener('click', () => cb.onSetDifficulty('normal'));
    this.diffHardBtn.addEventListener('click', () => cb.onSetDifficulty('hard'));

    this.root.querySelectorAll('[data-reduce-motion]').forEach((btn) => {
      const b = btn as HTMLButtonElement;
      this.reduceBtns.push(b);
      b.addEventListener('click', () => {
        const on = b.dataset.on !== '1';
        cb.onSetReduceMotion(on);
      });
    });

    this.root.querySelectorAll('[data-quality]').forEach((btn) => {
      const b = btn as HTMLButtonElement;
      this.qualityBtns.push(b);
      b.addEventListener('click', () => cb.onCycleQuality());
    });

    const routeMap = this.root.querySelector('[data-route-map]')!;
    for (const id of [1, 2, 3, 4, 5, 6] as IslandId[]) {
      const lore = ISLAND_LORE[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'route-node';
      btn.dataset.play = String(id);
      btn.dataset.routeNode = String(id);
      btn.innerHTML = `
        <span class="route-index">${id}</span>
        <span class="route-name">${ISLAND_LABELS[id]}</span>
        <span class="route-boss">${lore.epithet}</span>
        <span class="route-bounty">REC. ${formatBounty(lore.recommendedBounty)}</span>
        <span class="route-cleared">CLEARED ✓</span>
      `;
      btn.addEventListener('click', () => cb.onStartIsland(id));
      routeMap.appendChild(btn);
      this.islandBtns.set(id, btn);
      this.routeNodes.push(btn);
      const clearedEl = btn.querySelector('.route-cleared') as HTMLElement;
      clearedEl.textContent = '';
      this.routeClearedEls.push(clearedEl);
    }

    this.root.querySelector('[data-pause-btn]')!.addEventListener('click', () => cb.onResume());
    this.root.querySelector('[data-touch-btn]')!.addEventListener('click', () => cb.onToggleTouch());
    this.root.querySelector('[data-resume]')!.addEventListener('click', () => cb.onResume());
    this.root.querySelector('[data-pause-restart]')!.addEventListener('click', () => cb.onRestart());
    this.root.querySelector('[data-pause-touch]')!.addEventListener('click', () => cb.onToggleTouch());
    this.root.querySelector('[data-pause-title]')!.addEventListener('click', () => cb.onTitle());
    this.root.querySelector('[data-end-restart]')!.addEventListener('click', () => cb.onRestart());
    this.root.querySelector('[data-end-title-btn]')!.addEventListener('click', () => cb.onTitle());
    this.root.querySelector('[data-wanted-btn]')!.addEventListener('click', () => cb.onOpenWanted());
    this.waterPrompt.querySelector('[data-rescue-btn]')!.addEventListener('click', () => cb.onRescue());

    for (const selector of ['[data-orders-btn]', '[data-pause-orders]']) {
      this.root.querySelector(selector)!.addEventListener('click', () => cb.onOpenOrders());
    }
    for (const selector of ['[data-log-btn]', '[data-pause-log]']) {
      this.root.querySelector(selector)!.addEventListener('click', () => cb.onOpenLog());
    }
    for (const selector of ['[data-settings-btn]', '[data-pause-settings]']) {
      this.root.querySelector(selector)!.addEventListener('click', () => cb.onOpenSettings());
    }
  }

  /** Hide gameplay HUD panels while a cinematic voyage owns the screen. */
  public setVoyageMode(): void {
    this.root.dataset.screen = 'VOYAGE';
  }

  public dispose(): void {
    this.root.remove();
  }

  /** Update text only when it changed to avoid per-frame DOM mutations. */
  private setText(el: HTMLElement, value: string): void {
    if (el.textContent !== value) el.textContent = value;
  }

  public update(s: HudSnapshot): void {
    this.lastSnapshot = s;
    if (this.root.dataset.screen !== s.screen) this.root.dataset.screen = s.screen;
    const reduceMotionFlag = s.reduceMotion ? '1' : '0';
    if (this.root.dataset.reduceMotion !== reduceMotionFlag) this.root.dataset.reduceMotion = reduceMotionFlag;
    this.setText(this.islandTag, `ISLAND ${s.island}`);
    this.hpFill.style.width = `${Math.max(0, (s.hp / s.maxHp) * 100)}%`;
    this.staminaFill.style.width = `${Math.max(0, (s.stamina / s.maxStamina) * 100)}%`;
    this.hakiFill.style.width = `${Math.max(0, (s.haki / s.maxHaki) * 100)}%`;
    this.cdPistol.style.height = `${Math.min(1, s.pistolCdRatio) * 100}%`;
    this.cdGatling.style.height = `${Math.min(1, s.gatlingCdRatio) * 100}%`;
    this.cdBazooka.style.height = `${Math.min(1, s.bazookaCdRatio) * 100}%`;
    this.cdBalloon.style.height = `${Math.min(1, s.balloonCdRatio) * 100}%`;
    this.cdHaki.style.height = `${Math.min(1, s.hakiCdRatio) * 100}%`;
    this.diffNormalBtn.classList.toggle('active', s.difficulty === 'normal');
    this.diffHardBtn.classList.toggle('active', s.difficulty === 'hard');
    this.setText(this.koValue, String(s.koCount));
    this.setText(this.levelTagEl, `LV ${s.level}`);
    this.levelBarEl.style.width = `${Math.max(0, Math.min(1, s.levelProgress)) * 100}%`;
    this.setText(this.stageLabel, `CAMPS ${s.campsCleared} / ${s.campsTotal}`);
    this.setText(
      this.objectiveEl,
      s.rushTimeRemaining > 0
        ? `${s.objectiveText} • BOUNTY RUSH ${Math.ceil(s.rushTimeRemaining)}s`
        : s.objectiveText,
    );

    if (s.unlockedGear < 5) {
      const next = (s.unlockedGear + 1) as GearLevel;
      this.setText(
        this.progressEl,
        `LV ${s.level} • XP ${s.xpIntoLevel}/${s.xpNeed} • Bounty ${formatBounty(s.bounty)} • Next: Gear ${next} at LV ${gearUnlockLevel(next)}`,
      );
    } else {
      this.setText(
        this.progressEl,
        `LV ${s.level} • XP ${s.xpIntoLevel}/${s.xpNeed} • Bounty ${formatBounty(s.bounty)} • All Gears (1-5) unlocked`,
      );
    }

    const nextId = this.nextRouteIsland(s.clearedIslands);
    this.setText(
      this.routeTargetEl,
      nextId
        ? `NEXT LOG POSE: ISLAND ${nextId} — ${ISLAND_LORE[nextId].mapName.toUpperCase()}`
        : 'LOG POSE STILL — THE GRAND LINE IS COMPLETE',
    );
    for (let i = 0; i < this.routeNodes.length; i++) {
      const node = this.routeNodes[i];
      const id = Number(node.dataset.routeNode) as IslandId;
      const cleared = s.clearedIslands.includes(id);
      node.classList.toggle('cleared', cleared);
      node.classList.toggle('next', id === nextId);
      const clearedText = cleared ? 'CLEARED ✓' : '';
      if (this.routeClearedEls[i].textContent !== clearedText) {
        this.routeClearedEls[i].textContent = clearedText;
      }
    }
    this.routeShipEl.style.left = nextId ? `${8 + ((nextId - 1) / 5) * 84}%` : '96%';
    this.setText(this.bestEl, String(s.bestScore));

    const reduceLabel = `Reduce Motion: ${s.reduceMotion ? 'ON' : 'OFF'}`;
    const reduceFlag = s.reduceMotion ? '1' : '0';
    for (const b of this.reduceBtns) {
      this.setText(b, reduceLabel);
      if (b.dataset.on !== reduceFlag) b.dataset.on = reduceFlag;
    }
    const qualityLabel = `Quality: ${qualitySettingLabel(s.qualitySetting, s.qualityEffective)}`;
    for (const b of this.qualityBtns) {
      this.setText(b, qualityLabel);
      if (b.dataset.setting !== s.qualitySetting) b.dataset.setting = s.qualitySetting;
      if (b.dataset.level !== s.qualityEffective) b.dataset.level = s.qualityEffective;
    }

    // Gear / Seastone / Tarnished / Exhaustion status badge
    this.gearTagEl.classList.toggle('pulse', s.gearSwitchTimer > 0);
    if (s.seastoneLockTimer > 0) {
      this.gearTagEl.textContent = `🔒 LOCKED ${s.seastoneLockTimer.toFixed(1)}s`;
      this.gearTagEl.dataset.gear = 'locked';
    } else if (s.tarnishedTimer > 0) {
      this.gearTagEl.textContent = `TARNISHED ${s.tarnishedTimer.toFixed(1)}s`;
      this.gearTagEl.dataset.gear = 'weak';
    } else if (s.gear5ExhaustTimer > 0) {
      this.gearTagEl.textContent = `HUNGRY ${s.gear5ExhaustTimer.toFixed(1)}s`;
      this.gearTagEl.dataset.gear = 'weak';
    } else if (s.gear3WeakTimer > 0) {
      this.gearTagEl.textContent = `SHRUNKEN LEGS ${s.gear3WeakTimer.toFixed(1)}s`;
      this.gearTagEl.dataset.gear = 'weak';
    } else if (s.gear === 5) {
      this.gearTagEl.textContent = s.gear5Awakened
        ? `AWAKENED G5 ${Math.ceil(s.gear5Timer)}s`
        : `GEAR 5 ${Math.ceil(s.gear5Timer)}s`;
      this.gearTagEl.dataset.gear = '5';
    } else if (s.gear === 4) {
      this.gearTagEl.textContent = `G4 ${s.gear4Stance.toUpperCase()} ${Math.ceil(s.gear4Timer)}s`;
      this.gearTagEl.dataset.gear = '4';
    } else {
      this.gearTagEl.textContent = `GEAR ${s.gear}`;
      this.gearTagEl.dataset.gear = String(s.gear);
    }
    this.setText(this.armTagEl, s.armamentActive ? 'ARMAMENT ON' : 'ARMAMENT OFF');
    const armFlag = s.armamentActive ? '1' : '0';
    if (this.armTagEl.dataset.active !== armFlag) this.armTagEl.dataset.active = armFlag;

    // Combo badge with rank-up animation
    const showCombo = s.screen === 'PLAYING' && s.combo >= 2;
    this.comboBox.classList.toggle('visible', showCombo);
    if (showCombo) {
      this.setText(this.comboCountEl, `${s.combo} HIT`);
      if (this.comboRankEl.textContent !== s.comboRank) {
        this.comboRankEl.textContent = s.comboRank;
        this.comboRankEl.dataset.rank = s.comboRank;
        this.comboRankEl.classList.remove('rank-up');
        void this.comboRankEl.offsetWidth;
        this.comboRankEl.classList.add('rank-up');
      }
    }

    // Boss bar
    this.bossBar.classList.toggle('visible', s.screen === 'PLAYING' && s.bossActive);
    if (s.bossActive) {
      this.setText(this.bossNameEl, s.bossName);
      this.bossFill.style.width = `${Math.max(0, (s.bossHp / s.bossMaxHp) * 100)}%`;
      this.setText(
        this.bossPhaseEl,
        s.bossNeedsGear5
          ? 'USE GEAR 5 (5)!'
          : s.bossVulnerable
            ? 'WEAK POINT!'
            : `PHASE ${s.bossPhase}`,
      );
      this.bossPhaseEl.classList.toggle('vulnerable', s.bossVulnerable || s.bossNeedsGear5);
    }

    this.enemyPanel.style.opacity = s.targetAlive ? '1' : '0.4';
    this.setText(this.enemyNameEl, `${s.targetName} (${s.enemiesAlive}/${s.enemiesTotal})`);
    this.enemyHpFill.style.width = `${Math.max(0, (s.targetHp / s.targetMaxHp) * 100)}%`;
    this.setText(this.enemyStateBadge, s.targetState);
    if (this.enemyStateBadge.dataset.state !== s.targetState) this.enemyStateBadge.dataset.state = s.targetState;

    if (s.screen === 'PLAYING' && s.locked && s.targetAlive && s.enemyOnScreen) {
      this.lockReticle.style.display = 'block';
      this.lockReticle.style.transform = `translate(${s.enemyScreenX}px, ${s.enemyScreenY}px) translate(-50%, -50%)`;
    } else {
      this.lockReticle.style.display = 'none';
    }

    if (s.screen === 'PLAYING' && s.edgeArrowAngle !== null) {
      this.edgeArrowEl.classList.add('visible');
      this.edgeArrowEl.style.transform = `translate(-50%, -50%) rotate(${s.edgeArrowAngle}deg) translateY(-34vh)`;
    } else {
      this.edgeArrowEl.classList.remove('visible');
    }

    this.drawMinimap(s.minimap);

    if (s.screen === 'PLAYING') {
      this.renderOverheadBars(s.overheadBars);
      this.renderFloatingTexts(s.floatingTexts);
    } else {
      this.hideWorldLayers();
    }

    if (s.message && s.screen === 'PLAYING') {
      this.setText(this.toastEl, s.message);
      this.toastEl.classList.add('visible');
    } else {
      this.toastEl.classList.remove('visible');
    }

    this.waterPrompt.classList.toggle('visible', s.waterActive && s.screen === 'PLAYING');
    if (s.waterActive) {
      this.setText(this.waterTimerEl, Math.max(0, s.waterMax - s.waterTimer).toFixed(1));
    }

    this.vignette.style.opacity = s.reduceMotion ? '0' : String(Math.min(0.85, s.hurtFlash * 0.85));

    this.titleOverlay.classList.toggle('visible', s.screen === 'TITLE');
    this.pauseOverlay.classList.toggle('visible', s.screen === 'PAUSED');
    this.panelOverlay.classList.toggle('visible', s.panel !== null);
    if (s.panel !== this.lastPanel) {
      this.lastPanel = s.panel;
      this.renderPanel(s, s.panel);
    } else if (s.panel === 'settings') {
      this.updateSettingsLabels(s);
    }

    const isEnd = s.screen === 'VICTORY' || s.screen === 'DEFEAT';
    this.endOverlay.classList.toggle('visible', isEnd && !s.panel);
    if (isEnd) {
      this.setText(
        this.endTitle,
        s.screen === 'VICTORY'
          ? s.island === 6
            ? 'KING OF THE SEAS!'
            : `ISLAND ${s.island} CLEAR!`
          : 'DEFEATED',
      );
      this.setText(
        this.endSub,
        s.screen === 'VICTORY'
          ? `K.O.: ${s.koCount} • Best K.O.: ${s.bestScore} • LV ${s.level} • Bounty ${formatBounty(s.bounty)}`
          : `K.O.: ${s.koCount} • Best K.O.: ${s.bestScore}`,
      );
      this.setText(this.endBountyEl, formatBounty(s.bounty));
    }

    const audioTag = s.muted ? ' • SFX OFF' : '';
    const hakiHint = s.haki >= 50 ? ' • BURST READY (E)!' : '';
    this.setText(
      this.hintEl,
      s.pointerLocked
        ? `P pause • M mute • Esc unlock${audioTag}${hakiHint}`
        : `Click canvas to orbit (or drag)${audioTag}${hakiHint}`,
    );
  }

  private nextRouteIsland(cleared: IslandId[]): IslandId | null {
    for (const id of [1, 2, 3, 4, 5, 6] as IslandId[]) {
      if (!cleared.includes(id)) return id;
    }
    return null;
  }

  private renderPanel(s: HudSnapshot, panel: HudPanel): void {
    if (!panel) {
      this.panelBody.replaceChildren();
      return;
    }
    if (panel === 'orders') {
      this.renderOrders();
    } else if (panel === 'log') {
      this.renderLog(s);
    } else if (panel === 'settings') {
      this.renderSettings(s);
    } else if (panel === 'briefing') {
      this.renderStory(s.storyCard);
    } else if (panel === 'wanted') {
      this.renderWanted(s.rematch);
    }
  }

  private renderOrders(): void {
    this.panelBody.innerHTML = `
      <h2>CAPTAIN'S ORDERS</h2>
      <p class="menu-sub">Learn the crew's controls and every canon technique. Press Esc to return.</p>
      <div class="orders-grid">
        <section><h3>Controls</h3><ul class="move-list">
          <li><span class="move-key">WASD</span><span class="move-name">Move</span><span class="move-desc">Shift dash · Space jump · Q lock-on</span></li>
          <li><span class="move-key">P</span><span class="move-name">Pause / Orders</span><span class="move-desc">M toggles sound · X water rescue</span></li>
        </ul></section>
        <section><h3>Basic &amp; Gears</h3><ul class="move-list">${moveRows('basic')}${moveRows('gear2')}${moveRows('gear3')}</ul></section>
        <section><h3>Gear 4 &amp; 5</h3><ul class="move-list">${moveRows('gear4')}${moveRows('gear5')}</ul></section>
        <section><h3>Haki</h3><ul class="move-list">${moveRows('haki')}</ul></section>
      </div>
      <button type="button" class="btn-primary" data-close-panel>SET SAIL</button>
    `;
    this.bindClosePanel();
  }

  private renderLog(s: HudSnapshot): void {
    const records = (Object.keys(ISLAND_LORE) as unknown as IslandId[])
      .map((id) => {
        const lore = ISLAND_LORE[id];
        return `<li><span class="log-island">${lore.mapName}</span><span class="log-value">${recordSummary(s.adventureLog.bossRecords[id])}</span></li>`;
      })
      .join('');
    this.panelBody.innerHTML = `
      <h2>CAPTAIN'S LOG</h2>
      <p class="menu-sub">The crew's voyage so far — saved on this ship.</p>
      <div class="log-stats">
        <div><span>BOUNTY</span><strong>${formatBounty(s.bounty)}</strong></div>
        <div><span>LEVEL</span><strong>${s.level}</strong></div>
        <div><span>ISLANDS CLEARED</span><strong>${s.clearedIslands.length} / 6</strong></div>
        <div><span>BEST COMBO</span><strong>${s.adventureLog.bestCombo}</strong></div>
        <div><span>BEST TIME</span><strong>${s.adventureLog.bestTimeSeconds?.toFixed(1) ?? '—'}s</strong></div>
        <div><span>REMATCH WINS</span><strong>${s.adventureLog.rematchWins}</strong></div>
      </div>
      <ul class="log-records">${records}</ul>
      <div class="panel-actions">
        <button type="button" class="btn-secondary" data-export-save>Export Save</button>
        <button type="button" class="btn-secondary" data-import-save>Import Save</button>
        <button type="button" class="btn-secondary" data-reset-save>Reset Save</button>
        <button type="button" class="btn-primary" data-close-panel>CLOSE</button>
      </div>
      <textarea class="save-text" data-save-text placeholder="Paste exported save JSON here, then click Import Save"></textarea>
    `;
    this.bindClosePanel();
    this.panelBody.querySelector('[data-export-save]')!.addEventListener('click', () => this.callbacks.onExportSave());
    this.panelBody.querySelector('[data-import-save]')!.addEventListener('click', () => {
      const text = (this.panelBody.querySelector('[data-save-text]') as HTMLTextAreaElement).value.trim();
      if (text) this.callbacks.onImportSave(text);
    });
    this.panelBody.querySelector('[data-reset-save]')!.addEventListener('click', () => this.callbacks.onResetSave());
  }

  private renderSettings(s: HudSnapshot): void {
    const a = s.audioSettings;
    this.panelBody.innerHTML = `
      <h2>SHIP SETTINGS</h2>
      <p class="menu-sub">Tune the voyage. Settings are saved on this device.</p>
      <div class="settings-grid">
        <button type="button" class="btn-secondary" data-audio="muted">Master Sound: ${a.muted ? 'OFF' : 'ON'}</button>
        <button type="button" class="btn-secondary" data-audio="music">Music: ${a.music ? 'ON' : 'OFF'}</button>
        <button type="button" class="btn-secondary" data-audio="sfx">SFX: ${a.sfx ? 'ON' : 'OFF'}</button>
        <button type="button" class="btn-secondary" data-reduce-motion>Reduce Motion: ${s.reduceMotion ? 'ON' : 'OFF'}</button>
        <button type="button" class="btn-secondary" data-quality>Quality: ${qualitySettingLabel(s.qualitySetting, s.qualityEffective)}</button>
        <button type="button" class="btn-secondary" data-toggle-touch>Touch Controls</button>
      </div>
      <div class="panel-actions">
        <button type="button" class="btn-secondary" data-export-save>Export Save</button>
        <button type="button" class="btn-secondary" data-reset-save>Reset Save</button>
        <button type="button" class="btn-primary" data-close-panel>DONE</button>
      </div>
      <textarea class="save-text" data-save-text placeholder="Exported save JSON appears here"></textarea>
    `;
    this.bindClosePanel();
    this.panelBody.querySelectorAll('[data-audio]').forEach((el) => {
      el.addEventListener('click', () =>
        this.callbacks.onAudioToggle((el as HTMLElement).dataset.audio as 'muted' | 'music' | 'sfx'),
      );
    });
    this.panelBody.querySelectorAll('[data-reduce-motion]').forEach((el) => {
      el.addEventListener('click', () => {
        const current = this.lastSnapshot?.reduceMotion ?? s.reduceMotion;
        this.callbacks.onSetReduceMotion(!current);
      });
    });
    this.panelBody.querySelectorAll('[data-quality]').forEach((el) => {
      el.addEventListener('click', () => this.callbacks.onCycleQuality());
    });
    this.panelBody.querySelector('[data-toggle-touch]')!.addEventListener('click', () => this.callbacks.onToggleTouch());
    this.panelBody.querySelector('[data-export-save]')!.addEventListener('click', () => this.callbacks.onExportSave());
    this.panelBody.querySelector('[data-reset-save]')!.addEventListener('click', () => this.callbacks.onResetSave());
  }

  /** Update labels in place so typing in the save box is not interrupted. */
  private updateSettingsLabels(s: HudSnapshot): void {
    const a = s.audioSettings;
    const mutedBtn = this.panelBody.querySelector('[data-audio="muted"]');
    if (mutedBtn) mutedBtn.textContent = `Master Sound: ${a.muted ? 'OFF' : 'ON'}`;
    const musicBtn = this.panelBody.querySelector('[data-audio="music"]');
    if (musicBtn) musicBtn.textContent = `Music: ${a.music ? 'ON' : 'OFF'}`;
    const sfxBtn = this.panelBody.querySelector('[data-audio="sfx"]');
    if (sfxBtn) sfxBtn.textContent = `SFX: ${a.sfx ? 'ON' : 'OFF'}`;
    const reduceBtn = this.panelBody.querySelector('[data-reduce-motion]');
    if (reduceBtn) reduceBtn.textContent = `Reduce Motion: ${s.reduceMotion ? 'ON' : 'OFF'}`;
    const qualityBtn = this.panelBody.querySelector('[data-quality]');
    if (qualityBtn) qualityBtn.textContent = `Quality: ${qualitySettingLabel(s.qualitySetting, s.qualityEffective)}`;
  }

  private renderStory(card: StoryCard | null): void {
    if (!card) {
      this.panelBody.innerHTML = '<h2>LOG POSE</h2><button type="button" class="btn-primary" data-close-panel>CLOSE</button>';
      this.bindClosePanel();
      return;
    }
    this.panelBody.innerHTML = `
      <div class="story-badge den-den">DEN DEN MUSHI</div>
      <h2>${card.title}</h2>
      <p class="story-message">${card.message}</p>
      <button type="button" class="btn-primary" data-briefing-go>WEIGH ANCHOR</button><button type="button" class="btn-ghost" data-close-panel>NOT YET</button>
    `;
    this.bindClosePanel();
    this.panelBody
      .querySelector('[data-briefing-go]')!
      .addEventListener('click', () => this.callbacks.onBriefingContinue());
  }

  private renderWanted(rematch: WantedRematch | null): void {
    if (!rematch) {
      this.panelBody.innerHTML = '<h2>WANTED BOARD</h2><button type="button" class="btn-primary" data-close-panel>CLOSE</button>';
      this.bindClosePanel();
      return;
    }
    this.panelBody.innerHTML = `
      <div class="wanted-head">WANTED BOARD — BOSS REMATCH</div>
      <h2>${rematch.bossName}</h2>
      <p class="menu-sub">${rematch.epithet} · Island ${rematch.island}</p>
      <div class="wanted-poster"><div class="wanted-name">${rematch.bossName.toUpperCase()}</div><div class="wanted-bounty">BONUS +${formatBounty(rematch.bountyBonus)}</div></div>
      <p class="record-line">BEST: ${recordSummary(rematch.record)}</p>
      <div class="panel-actions">
        <button type="button" class="btn-primary" data-rematch>REMATCH</button>
        ${rematch.rushAvailable ? '<button type="button" class="btn-secondary" data-rush>BOUNTY RUSH</button>' : ''}
        <button type="button" class="btn-ghost" data-close-panel>CLOSE</button>
      </div>
    `;
    this.bindClosePanel();
    this.panelBody.querySelector('[data-rematch]')!.addEventListener('click', () =>
      this.callbacks.onStartRematch(rematch.island, false),
    );
    this.panelBody.querySelector('[data-rush]')?.addEventListener('click', () =>
      this.callbacks.onStartRematch(rematch.island, true),
    );
  }

  private bindClosePanel(): void {
    this.panelBody.querySelector('[data-close-panel]')?.addEventListener('click', () => this.callbacks.onClosePanel());
  }

  /** Reuse one DOM node per overhead bar so per-frame updates do not rebuild the layer. */
  private renderOverheadBars(items: OverheadBarItem[]): void {
    for (let i = 0; i < items.length; i++) {
      const b = items[i];
      let el = this.overheadEls[i];
      if (!el) {
        el = document.createElement('div');
        el.appendChild(document.createElement('div'));
        this.overheadLayer.appendChild(el);
        this.overheadEls.push(el);
      }
      const cls = b.isBoss ? 'overhead-bar boss' : 'overhead-bar';
      if (el.className !== cls) el.className = cls;
      el.style.display = '';
      el.style.transform = `translate(${b.x}px,${b.y}px) translate(-50%,-50%)`;
      (el.firstElementChild as HTMLElement).style.width = `${Math.max(0, b.ratio * 100)}%`;
    }
    for (let i = items.length; i < this.overheadEls.length; i++) {
      this.overheadEls[i].style.display = 'none';
    }
  }

  /** Reuse one DOM node per floating number so per-frame updates do not rebuild the layer. */
  private renderFloatingTexts(items: FloatingTextItem[]): void {
    for (let i = 0; i < items.length; i++) {
      const f = items[i];
      let el = this.floatEls[i];
      if (!el) {
        el = document.createElement('div');
        this.floatLayer.appendChild(el);
        this.floatEls.push(el);
      }
      if (el.className !== 'float-num') el.className = 'float-num';
      if (el.textContent !== f.text) el.textContent = f.text;
      el.style.display = '';
      el.style.transform = `translate(${f.x}px,${f.y}px) translate(-50%,-50%) scale(${f.scale})`;
      el.style.color = f.color;
      el.style.opacity = String(f.opacity);
    }
    for (let i = items.length; i < this.floatEls.length; i++) {
      this.floatEls[i].style.display = 'none';
    }
  }

  private hideWorldLayers(): void {
    for (const el of this.overheadEls) el.style.display = 'none';
    for (const el of this.floatEls) el.style.display = 'none';
  }

  private drawMinimap(m: MinimapData): void {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const size = 120;
    const pad = 7;
    const span = size - pad * 2;
    const half = (m.size || 100) * 0.5;
    const toX = (x: number) => pad + ((x + half) / (half * 2)) * span;
    const toY = (z: number) => pad + ((z + half) / (half * 2)) * span;

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(7, 16, 32, 0.78)';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(1, 1, size - 2, size - 2);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(size / 2, pad);
    ctx.lineTo(size / 2, size - pad);
    ctx.moveTo(pad, size / 2);
    ctx.lineTo(size - pad, size / 2);
    ctx.stroke();

    const dx = toX(m.dock.x);
    const dy = toY(m.dock.z);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(dx - 3, dy - 3, 6, 6);

    for (const c of m.camps) {
      const cx = toX(c.x);
      const cy = toY(c.z);
      const r = Math.max(4, (c.radius / (half * 2)) * span);
      if (c.state === 'cleared') {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.85)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = c.state === 'alerted' ? 'rgba(248, 113, 113, 0.75)' : 'rgba(248, 113, 113, 0.3)';
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (m.boss) {
      const bx = toX(m.boss.x);
      const by = toY(m.boss.z);
      ctx.fillStyle = m.boss.defeated ? '#64748b' : m.boss.active ? '#fb923c' : '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(bx, by - 5);
      ctx.lineTo(bx + 5, by + 4);
      ctx.lineTo(bx - 5, by + 4);
      ctx.closePath();
      ctx.fill();
    }

    if (m.objective) {
      const ox = toX(m.objective.x);
      const oy = toY(m.objective.z);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.strokeRect(ox - 4, oy - 4, 8, 8);
    }

    const px = toX(m.player.x);
    const py = toY(m.player.z);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(px, py, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}
