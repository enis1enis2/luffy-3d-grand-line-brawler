import * as THREE from 'three';
import type { Boss } from './BossTypes';
import { CameraRig } from './core/CameraRig';
import { GameLoop } from './core/GameLoop';
import { InputManager } from './core/InputManager';
import type {
  AttackKind,
  GearLevel,
  IslandId,
  LevelData,
  ObstacleDef,
  SpawnDef,
} from './core/types';
import { BladeAssassin } from './entities/BladeAssassin';
import { CannonCrew } from './entities/CannonCrew';
import { ClownPirate } from './entities/ClownPirate';
import type { Enemy } from './entities/Enemy';
import { FishmanBrawler } from './entities/FishmanBrawler';
import { MarineGrunt } from './entities/MarineGrunt';
import { MeatPickup } from './entities/Pickup';
import { Player } from './entities/Player';
import { Projectile } from './entities/Projectile';
import { SeastoneHunter } from './entities/SeastoneHunter';
import { ShieldGuard } from './entities/ShieldGuard';
import { TidalEmperor } from './entities/TidalEmperor';
import { buildArena, isSafeGroundAt, setArenaShadowQuality, type ArenaBuildResult } from './levels/ArenaBuilder';
import island1Raw from './levels/island1.json';
import island2Raw from './levels/island2.json';
import island3Raw from './levels/island3.json';
import island4Raw from './levels/island4.json';
import island5Raw from './levels/island5.json';
import island6Raw from './levels/island6.json';
import { AudioSystem } from './systems/AudioSystem';
import { createBossForGame } from './systems/BossFactory';
import {
  createCombatCallbacks,
  createPlayerCallbacks,
  type CombatHandlerHost,
} from './systems/CombatHandlers';
import { CombatSystem } from './systems/CombatSystem';
import { disposeObject3D, removeAndDispose } from './systems/Dispose';
import { HakiEffects, type HakiMomentKind } from './systems/HakiEffects';
import {
  computeObjective,
  countAliveEnemies,
  countClearedCamps,
  evaluateBossGate,
  findNearestAliveEnemy,
  getCampMapState,
  getDockDef,
  getMaxUnlockedGear,
  isBossKind,
  isCampCleared,
} from './systems/EncounterRules';
import { ISLAND_LORE } from './systems/IslandLore';
import { ParticleSystem } from './systems/ParticleSystem';
import {
  nextQualitySetting,
  QUALITY_PROFILES,
  qualitySettingLabel,
  resolveQualityLevel,
  type QualityLevel,
  type QualitySetting,
} from './systems/Quality';
import { CheatSystem } from './systems/CheatSystem';
import { NetworkClient } from './multiplayer/NetworkClient';
import { RemotePlayer } from './multiplayer/RemotePlayer';
import {
  bountyForXp,
  computeXpGain,
  ENEMY_COLOR,
  formatBounty,
  gearLabel,
  gearUnlockLevel,
  MAX_LEVEL,
  STARTING_BOUNTY,
  xpForLevel,
} from './systems/Progression';
import {
  emptyAdventureLog,
  exportSave,
  importSave,
  loadAdventureLog,
  loadAudioSettings,
  loadBestScore,
  loadClearedIslands,
  loadOrdersSeen,
  loadProgressRecord,
  loadQualitySetting,
  loadReduceMotion,
  markClearedIsland,
  resetSave,
  saveAdventureLog,
  saveAudioSettings,
  saveBestScore,
  saveOrdersSeen,
  saveProgressRecord,
  saveQualitySetting,
  saveReduceMotion,
  type AdventureLog,
  type AudioSettings,
  type BossRecord as BossRecordRank,
} from './systems/SaveStore';
import {
  HUD,
  type Difficulty,
  type FloatingTextItem,
  type HudPanel,
  type MinimapCamp,
  type MinimapData,
  type OverheadBarItem,
  type ScreenMode,
  type StoryCard,
  type WantedRematch,
} from './ui/HUD';
import { buildHudSnapshot } from './ui/HudSnapshotBuilder';
import { DebugOverlay } from './ui/DebugOverlay';
import { TouchControls } from './ui/TouchControls';
import { VoyageDirector, type VoyageMode, type VoyageVictoryData } from './voyage/VoyageDirector';

interface TouchQueue {
  pistol: boolean;
  gatling: boolean;
  bazooka: boolean;
  jump: boolean;
  dash: boolean;
  haki: boolean;
  armament: boolean;
  rocket: boolean;
  lock: boolean;
  balloon: boolean;
  stance: boolean;
  gear: GearLevel | 0;
}

function emptyTouchQueue(): TouchQueue {
  return {
    pistol: false,
    gatling: false,
    bazooka: false,
    jump: false,
    dash: false,
    haki: false,
    armament: false,
    rocket: false,
    lock: false,
    balloon: false,
    stance: false,
    gear: 0,
  };
}

/** Clear a queue in place so the fixed step does not allocate a new object every tick. */
function resetTouchQueue(q: TouchQueue): TouchQueue {
  q.pistol = false;
  q.gatling = false;
  q.bazooka = false;
  q.jump = false;
  q.dash = false;
  q.haki = false;
  q.armament = false;
  q.rocket = false;
  q.lock = false;
  q.balloon = false;
  q.stance = false;
  q.gear = 0;
  return q;
}

const ISLAND_DATA: Record<IslandId, LevelData> = {
  1: island1Raw as LevelData,
  2: island2Raw as LevelData,
  3: island3Raw as LevelData,
  4: island4Raw as LevelData,
  5: island5Raw as LevelData,
  6: island6Raw as LevelData,
};

/** Bounty Rush: clear every camp within this many seconds for a bonus. */
const RUSH_CAMP_TIME_LIMIT = 90;

interface FloatingWorldText {
  world: THREE.Vector3;
  text: string;
  color: string;
  age: number;
  life: number;
}

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly cameraRig: CameraRig;
  private readonly input: InputManager;
  private readonly audio: AudioSystem;
  private readonly player: Player;
  private readonly enemies: Enemy[] = [];
  private readonly projectiles: Projectile[] = [];
  private readonly pickups: MeatPickup[] = [];
  private readonly particles: ParticleSystem;
  private readonly combat: CombatSystem;
  private readonly cheats: CheatSystem;
  private readonly net: NetworkClient;
  private readonly remotePlayers = new Map<string, RemotePlayer>();
  private multiplayerActive = false;
  private pvpMode = false;
  private readonly hud: HUD;
  private readonly touch: TouchControls;
  private readonly loop: GameLoop;
  private readonly voyage: VoyageDirector;
  private readonly debugOverlay: DebugOverlay;
  private readonly debugMode = new URLSearchParams(window.location.search).get('debug') === '1';

  private arena: ArenaBuildResult | null = null;
  private activeObstacles: ObstacleDef[] = [];
  private currentIsland: IslandId = 1;
  private level: LevelData;

  private readonly haki: HakiEffects;

  private lockedEnemy: Enemy | null = null;
  private activeBoss: Boss | null = null;
  private bossFightStarted = false;
  private gateLocked = false;
  /** Edge-trigger so the "clear all camps first" hint shows once per arena entry. */
  private bossGateHinted = false;
  private koCount = 0;
  private totalKos = 0;
  /** True only after the scripted final-boss Phase 2 Gear 5 awakening. */
  private bossGear5Awakened = false;
  private armorHintTimer = 0;

  // Progression (XP, level curve, bounty)
  private powerLevel = 1;
  private xpTotal = 0;
  private xpIntoLevel = 0;
  /** Kept for dev-only testHooks.getDisposeDiagnostics(). */
  private container!: HTMLElement;
  private xpNeed = xpForLevel(1);
  private bounty = STARTING_BOUNTY;
  private islandStartBounty = STARTING_BOUNTY;
  private xpGainedThisIsland = 0;
  private bestScore = 0;
  private clearedIslands: IslandId[] = [];
  private adventureLog: AdventureLog = emptyAdventureLog();
  private audioSettings: AudioSettings = { muted: false, music: true, sfx: true };
  private ordersSeen = false;
  private panel: HudPanel = null;
  private storyCard: StoryCard | null = null;
  private pendingBriefingIsland: IslandId | null = null;
  private rematchIsland: IslandId | null = null;
  private rematchRush = false;
  private rushTimeRemaining = 0;
  private isRematchRun = false;
  private islandRunTime = 0;
  private islandHitsTaken = 0;
  private bossFightTime = 0;
  private bossHitsTaken = 0;
  private bossRanks = new WeakMap<Enemy, number>();
  private signatureFinisherCooldown = 0;

  // Encounters / camps
  private spawnGraceTimer = 0;
  private readonly campClearedAnnounced = new Set<string>();
  private alertedBroadcast = new WeakMap<Enemy, boolean>();
  private farTimers = new WeakMap<Enemy, number>();
  private readonly marineReinforcementsCalled = new WeakSet<Enemy>();

  /** Monotonic simulated seconds; test hooks use it for game-time measurements. */
  public simTime = 0;

  private screen: ScreenMode = 'TITLE';
  private difficulty: Difficulty = 'normal';
  private reduceMotion = false;
  private qualitySetting: QualitySetting = 'auto';
  private qualityEffective: QualityLevel = 'high';
  private autoQualityAnchor = 0;
  private autoQualityFrames = 0;
  private toastMessage: string | null = null;
  private toastTimer = 0;
  private toastHold = 0;

  private comboCount = 0;
  private comboTimer = 0;
  private readonly floatingTexts: FloatingWorldText[] = [];
  private readonly minimapCampsPool: MinimapCamp[] = [];
  private readonly overheadBarPool: OverheadBarItem[] = [];
  private readonly overheadBarItemPool: OverheadBarItem[] = [];
  private readonly floatingTextPool: FloatingTextItem[] = [];
  private readonly floatingTextItemPool: FloatingTextItem[] = [];

  // Water hazard (Devil Fruit weakness)
  private waterActive = false;
  private waterTimer = 0;
  private readonly waterMax = 3.0;
  private rescueQueued = false;
  private readonly lastSafeGround = new THREE.Vector3();

  // Voyage state
  private voyageMode: VoyageMode | null = null;
  private voyageTargetIsland: IslandId | null = null;

  private fpsSmooth = 60;

  // Queued touch actions, consumed once per fixed step
  private touchQueue: TouchQueue = emptyTouchQueue();
  private touchQueueSpare: TouchQueue = emptyTouchQueue();

  private readonly tmpForward = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpMove = new THREE.Vector3();
  private readonly tmpAttackDir = new THREE.Vector3();
  private readonly tmpProj = new THREE.Vector3();
  private readonly tmpVecA = new THREE.Vector3();
  private disposed = false;
  private finalReturnTimer: number | null = null;
  private visibilityHidden = false;

  private readonly handleCanvasMouseDown = (): void => {
    this.audio.unlock();
  };

  private readonly handleCanvasClick = (): void => {
    this.audio.unlock();
    if (this.screen === 'PLAYING' && !this.input.pointerLocked && !this.touch.visible) {
      this.input.requestPointerLock();
    }
  };

  constructor(container: HTMLElement) {
    this.container = container;
    void this.container;
    this.level = ISLAND_DATA[1];

    this.bestScore = loadBestScore();
    this.clearedIslands = loadClearedIslands();
    this.adventureLog = loadAdventureLog();
    this.audioSettings = loadAudioSettings();
    this.ordersSeen = loadOrdersSeen();
    this.reduceMotion = loadReduceMotion();
    this.qualitySetting = loadQualitySetting();
    this.qualityEffective = resolveQualityLevel(this.qualitySetting);
    const progress = loadProgressRecord();
    this.totalKos = progress.totalKos;
    this.xpTotal = progress.xpTotal;
    this.powerLevel = progress.powerLevel;
    this.xpIntoLevel = progress.xpIntoLevel;
    this.xpNeed = progress.xpNeed;
    this.bounty = progress.bounty;

    // MSAA is costly on fill-rate-limited devices, so only the high profile enables it.
    this.renderer = new THREE.WebGLRenderer({ antialias: this.qualityEffective === 'high', powerPreference: 'high-performance' });
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.applyRendererResolution();
    this.renderer.shadowMap.enabled = QUALITY_PROFILES[this.qualityEffective].shadows;
    container.appendChild(this.renderer.domElement);
    // IR multi-touch surfaces: prevent browser zoom, text selection, and
    // scroll/bounce gestures on the game canvas.
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.style.userSelect = 'none';
    this.renderer.domElement.style.webkitUserSelect = 'none';

    this.scene = new THREE.Scene();
    this.cameraRig = new CameraRig(window.innerWidth / window.innerHeight);
    this.cameraRig.setReduceMotion(this.reduceMotion);
    this.arena = buildArena(this.scene, this.level, this.qualityEffective);
    this.activeObstacles = this.level.obstacles;

    this.audio = new AudioSystem();
    this.audio.setMuted(this.audioSettings.muted);
    this.audio.setMusicEnabled(this.audioSettings.music);
    this.audio.setSfxEnabled(this.audioSettings.sfx);
    this.input = new InputManager(this.renderer.domElement);
    this.renderer.domElement.addEventListener('mousedown', this.handleCanvasMouseDown);
    this.renderer.domElement.addEventListener('click', this.handleCanvasClick);

    this.particles = new ParticleSystem(this.scene);
    this.applyQualityProfile();
    const handlerHost: CombatHandlerHost = {
      audio: this.audio,
      particles: this.particles,
      cameraRig: this.cameraRig,
      tmpVec: this.tmpVecA,
      getPlayer: () => this.player,
      getPowerLevel: () => this.powerLevel,
      showToast: (text, duration) => this.showToast(text, duration),
      spawnFloatingText: (origin, heightOffset, text, color, life) =>
        this.spawnFloatingText(origin, heightOffset, text, color, life),
      addComboHit: () => {
        this.comboCount += 1;
        this.comboTimer = 2.8;
      },
      registerKo: (enemy, opts) => this.registerKo(enemy, opts),
      enterDefeat: () => this.enterDefeat(),
      canStartArmorHint: () => this.armorHintTimer <= 0,
      startArmorHint: () => {
        this.armorHintTimer = 3.5;
      },
      clearToastHold: () => {
        this.toastHold = 0;
      },
      notePlayerHit: (damage, isSeastone) => {
        if (damage <= 0) return;
        this.islandHitsTaken += 1;
        if (this.bossFightStarted) this.bossHitsTaken += 1;
        // Black-spark clash belongs to Armament hardening, seastone contact, or a boss exchange.
        if (this.player.armamentActive || isSeastone || this.bossFightStarted) {
          this.recordHakiMoment('armament');
        }
      },
    };

    this.player = new Player(this.scene, this.level.playerSpawn, createPlayerCallbacks(handlerHost));
    this.player.applyPowerLevel(this.powerLevel);
    this.player.setMaxUnlockedGear(getMaxUnlockedGear(this.powerLevel, this.bossGear5Awakened));

    this.combat = new CombatSystem(this.particles, this.cameraRig, createCombatCallbacks(handlerHost));
    this.cheats = new CheatSystem();
    this.net = new NetworkClient();
    this.haki = new HakiEffects({
      scene: this.scene,
      audio: this.audio,
      particles: this.particles,
      cameraRig: this.cameraRig,
      getPlayer: () => this.player,
      getEnemies: () => this.enemies,
      getScreen: () => this.screen,
      getSignatureCooldown: () => this.signatureFinisherCooldown,
      setSignatureCooldown: (seconds) => {
        this.signatureFinisherCooldown = seconds;
      },
      showToast: (text, duration) => this.showToast(text, duration),
      spawnFloatingText: (origin, heightOffset, text, color, life) =>
        this.spawnFloatingText(origin, heightOffset, text, color, life),
      registerConquerorKo: (enemy) => this.registerKo(enemy, { sneak: false, attackKind: 'conqueror' }),
      computeAttackDir: () => this.computeAttackDir(),
    });

    this.touch = new TouchControls(container, {
      onPistol: () => { this.audio.unlock(); this.touchQueue.pistol = true; },
      onGatling: () => { this.audio.unlock(); this.touchQueue.gatling = true; },
      onBazooka: () => { this.audio.unlock(); this.touchQueue.bazooka = true; },
      onJump: () => { this.audio.unlock(); this.touchQueue.jump = true; },
      onDash: () => { this.audio.unlock(); this.touchQueue.dash = true; },
      onHaki: () => { this.audio.unlock(); this.touchQueue.haki = true; },
      onArmament: () => { this.audio.unlock(); this.touchQueue.armament = true; },
      onRocket: () => { this.audio.unlock(); this.touchQueue.rocket = true; },
      onLock: () => { this.audio.unlock(); this.touchQueue.lock = true; },
      onBalloon: () => { this.audio.unlock(); this.touchQueue.balloon = true; },
      onStance: () => { this.audio.unlock(); this.touchQueue.stance = true; },
      onGear: (g) => { this.audio.unlock(); this.touchQueue.gear = g; },
      onCameraRotate: (dir) => { this.cameraRig.rotateYaw(dir === 'left' ? -0.4 : 0.4); },
      onCameraReset: () => { this.cameraRig.resetYaw(); },
      onFinisher: () => { this.audio.unlock(); this.triggerSignatureFinisher(); },
      onMute: () => {
        this.audioSettings = { ...this.audioSettings, muted: !this.audioSettings.muted };
        this.audio.setMuted(this.audioSettings.muted);
        saveAudioSettings(this.audioSettings);
        this.showToast(this.audioSettings.muted ? 'MASTER SOUND OFF' : 'MASTER SOUND ON', 0.8);
      },
    });

    this.hud = new HUD(container, {
      onStartIsland: (island) => this.handleStartIsland(island),
      onSetDifficulty: (d) => { this.difficulty = d; },
      onResume: () => this.togglePause(),
      onRestart: () => this.loadIsland(this.currentIsland),
      onTitle: () => this.returnToTitle(),
      onToggleTouch: () => this.touch.toggle(),
      onSetReduceMotion: (enabled) => this.setReduceMotion(enabled),
      onCycleQuality: () => this.cycleQualitySetting(),
      onRescue: () => { this.rescueQueued = true; },
      onOpenOrders: () => this.openOrders(),
      onClosePanel: () => this.closePanel(),
      onOpenLog: () => this.openLog(),
      onOpenSettings: () => this.openSettings(),
      onAudioToggle: (channel) => this.toggleAudio(channel),
      onExportSave: () => this.exportSaveText(),
      onImportSave: (text) => this.importSaveText(text),
      onResetSave: () => this.resetSave(),
      onBriefingContinue: () => this.startBriefedIsland(),
      onStartRematch: (island, rush) => this.startRematch(island, rush),
      onOpenWanted: () => this.openWanted(),
      onSubmitCode: (code) => this.submitCode(code),
      onOpenMultiplayer: (code) => this.openMultiplayer(code),
    });

    this.voyage = new VoyageDirector(container);
    this.debugOverlay = new DebugOverlay(container);
    if (this.debugMode) {
      this.debugOverlay.enable();
    }

    this.spawnEncounters();
    this.lastSafeGround.copy(this.player.position);
    // First-run onboarding: Captain's Orders opens over the title screen once.
    if (!this.ordersSeen && !this.debugMode) {
      this.ordersSeen = true;
      saveOrdersSeen(true);
      this.panel = 'orders';
    }

    this.loop = new GameLoop(this.fixedUpdate, this.render);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('pagehide', this.handlePageHide);
    window.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.loop.start();
  }

  private readonly handlePageHide = (): void => {
    this.dispose();
  };

  private readonly handleVisibilityChange = (): void => {
    this.visibilityHidden = document.hidden;
    if (this.visibilityHidden) {
      this.loop.stop();
    } else if (!this.disposed) {
      this.loop.start();
    }
    this.audio.setPageHidden(this.visibilityHidden);
  };

  /** Stop the loop, remove listeners, and release DOM and GPU resources. */
  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.finalReturnTimer !== null) {
      window.clearTimeout(this.finalReturnTimer);
      this.finalReturnTimer = null;
    }
    this.loop.stop();
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pagehide', this.handlePageHide);
    window.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.removeEventListener('mousedown', this.handleCanvasMouseDown);
    this.renderer.domElement.removeEventListener('click', this.handleCanvasClick);
    document.exitPointerLock?.();
    this.input.dispose();
    this.touch.dispose();
    this.hud.dispose();
    this.voyage.dispose();
    this.debugOverlay.dispose();
    this.clearEnemies();
    this.clearTransients();
    this.arena?.dispose();
    this.arena = null;
    this.particles.dispose();
    disposeObject3D(this.scene);
    this.scene.traverse((obj) => {
      const light = obj as THREE.DirectionalLight;
      if (light.shadow?.map) light.shadow.map.dispose();
    });
    this.scene.clear();
    this.audio.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  // ------------------------------------------------------------------ saves

  private setReduceMotion(enabled: boolean): void {
    this.reduceMotion = enabled;
    this.cameraRig.setReduceMotion(enabled);
    saveReduceMotion(enabled);
    this.showToast(enabled ? 'REDUCE MOTION ON' : 'REDUCE MOTION OFF', 0.9);
  }

  private applyRendererResolution(): void {
    const profile = QUALITY_PROFILES[this.qualityEffective];
    let dpr = Math.min(window.devicePixelRatio || 1, profile.pixelRatioCap);
    // On 4K UHD displays, cap DPR at 1.5 so integrated Core i3 graphics are not
    // overwhelmed by fill-rate on a 3840x2160 canvas.
    if (
      window.devicePixelRatio &&
      window.devicePixelRatio > 1.5 &&
      (window.screen.width >= 2160 || window.screen.height >= 1440)
    ) {
      dpr = Math.min(dpr, 1.5);
    }
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  private applyQualityProfile(): void {
    const profile = QUALITY_PROFILES[this.qualityEffective];
    this.renderer.shadowMap.enabled = profile.shadows;
    setArenaShadowQuality(profile.shadows, profile.shadowMapSize);
    this.particles.setQuality(profile.particleScale);
    this.applyRendererResolution();
    // Shader programs depend on shadow state, so rebuild materials when quality changes.
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      const material = mesh.material;
      if (!material) return;
      const materials = Array.isArray(material) ? material : [material];
      for (const m of materials) m.needsUpdate = true;
    });
  }

  private setQualitySetting(setting: QualitySetting): void {
    this.qualitySetting = setting;
    saveQualitySetting(setting);
    this.qualityEffective = resolveQualityLevel(setting);
    this.autoQualityAnchor = 0;
    this.autoQualityFrames = 0;
    this.applyQualityProfile();
    this.toastHold = Math.max(this.toastHold, 0.4);
    this.showToast(
      `QUALITY: ${qualitySettingLabel(setting, this.qualityEffective).toUpperCase()}`,
      1.1,
    );
  }

  private cycleQualitySetting(): void {
    this.setQualitySetting(nextQualitySetting(this.qualitySetting));
  }

  /** Auto mode steps down one level when gameplay stays below 28 FPS for 1.5 s. */
  private trackAutoQuality(): void {
    if (
      this.qualitySetting !== 'auto' ||
      this.qualityEffective === 'low' ||
      this.screen !== 'PLAYING' ||
      document.hidden
    ) {
      this.autoQualityAnchor = 0;
      this.autoQualityFrames = 0;
      return;
    }
    const now = performance.now();
    if (this.autoQualityAnchor === 0) {
      this.autoQualityAnchor = now;
      this.autoQualityFrames = 0;
      return;
    }
    this.autoQualityFrames += 1;
    const elapsed = now - this.autoQualityAnchor;
    if (elapsed < 1500) return;
    const fps = (this.autoQualityFrames * 1000) / elapsed;
    this.autoQualityAnchor = now;
    this.autoQualityFrames = 0;
    if (!Number.isFinite(fps) || fps >= 28) return;
    const next: QualityLevel = this.qualityEffective === 'high' ? 'medium' : 'low';
    this.qualityEffective = next;
    this.applyQualityProfile();
    // Do not overwrite gameplay toasts (level-up, camp cleared, boss warning).
    if (this.toastTimer <= 0 && this.toastMessage === null) {
      this.showToast(`QUALITY AUTO: ${next.toUpperCase()}`, 1.4);
    }
  }

  private saveProgress(): void {
    saveProgressRecord({
      totalKos: this.totalKos,
      xpTotal: this.xpTotal,
      xpIntoLevel: this.xpIntoLevel,
      powerLevel: this.powerLevel,
      xpNeed: this.xpNeed,
      bounty: this.bounty,
      bossGear5Awakened: this.bossGear5Awakened,
    });
  }

  // ------------------------------------------------------------ voyage UI panels

  private openOrders(): void {
    this.audio.unlock();
    this.panel = 'orders';
    if (!this.ordersSeen) {
      this.ordersSeen = true;
      saveOrdersSeen(true);
    }
  }

  private openLog(): void {
    this.audio.unlock();
    this.panel = 'log';
  }

  private openSettings(): void {
    this.audio.unlock();
    this.panel = 'settings';
  }

  private openWanted(): void {
    const island = this.rematchIsland ?? this.currentIsland;
    this.rematchIsland = island;
    this.panel = 'wanted';
  }

  private async submitCode(code: string): Promise<void> {
    const result = await this.cheats.redeem(code);
    this.showToast(result.message, 1.5);
  }

  private async openMultiplayer(code: string, mode = 'coop'): Promise<void> {
    let roomCode = code.trim().toUpperCase();
    if (!roomCode) {
      try {
        const res = await fetch('https://luffy-multiplayer.enispolat64.workers.dev/lobby/create', { method: 'POST' });
        const data = await res.json();
        roomCode = data.code;
      } catch {
        this.showToast('NETWORK ERROR', 1.5);
        return;
      }
    }
    this.net.onOpen = () => this.showToast(`CONNECTED TO ROOM ${roomCode}`, 2.0);
    this.net.onMessage = (m) => {
      if (m.type === 'player-joined') this.showToast(`PLAYER JOINED`, 1.2);
      if (m.type === 'player-left') {
        const rp = this.remotePlayers.get(m.id);
        if (rp) { rp.dispose(this.scene); this.remotePlayers.delete(m.id); }
        this.showToast(`PLAYER LEFT`, 1.2);
      }
      if (m.type === 'welcome') {
        this.multiplayerActive = true;
        this.net.isHost = m.host;
        this.pvpMode = m.mode === 'pvp';
        if (this.pvpMode) {
          // PvP: fresh arena with no enemies.
          this.arena = buildArena(this.scene, this.level, this.qualityEffective);
          this.activeObstacles = this.level.obstacles;
          this.clearEnemies();
          this.showToast('PvP ARENA — FIGHT!', 2.0);
        }
      }
      if (m.type === 'state' && m.from !== this.net.id) {
        let rp = this.remotePlayers.get(m.from);
        if (!rp) { rp = new RemotePlayer(m.from, 'Player', this.scene); this.remotePlayers.set(m.from, rp); }
        rp.applyState(m.x, m.y, m.z, m.rot, m.hp);
      }
    };
    this.net.connect(roomCode, mode);
    this.showToast(`JOINING ROOM ${roomCode}...`, 1.5);
  }

  private closePanel(): void {
    if (this.panel === 'briefing') {
      this.panel = null;
      this.pendingBriefingIsland = null;
      return;
    }
    this.panel = null;
  }

  private toggleAudio(channel: 'muted' | 'music' | 'sfx'): void {
    this.audio.unlock();
    this.audioSettings = { ...this.audioSettings, [channel]: !this.audioSettings[channel] };
    this.audio.setMuted(this.audioSettings.muted);
    this.audio.setMusicEnabled(this.audioSettings.music);
    this.audio.setSfxEnabled(this.audioSettings.sfx);
    saveAudioSettings(this.audioSettings);
    this.showToast(
      channel === 'muted'
        ? this.audioSettings.muted ? 'MASTER SOUND OFF' : 'MASTER SOUND ON'
        : channel === 'music'
          ? this.audioSettings.music ? 'MUSIC ON' : 'MUSIC OFF'
          : this.audioSettings.sfx ? 'SFX ON' : 'SFX OFF',
      0.8,
    );
  }

  private setSaveText(text: string): void {
    const area = document.querySelector('[data-save-text]') as HTMLTextAreaElement | null;
    if (area) area.value = text;
  }

  private exportSaveText(): void {
    const text = exportSave();
    this.setSaveText(text);
    void navigator.clipboard?.writeText(text).catch(() => {});
    this.showToast('SAVE EXPORTED TO TEXT BOX', 1.2);
  }

  private importSaveText(text: string): void {
    const data = importSave(text);
    if (!data) {
      this.showToast('INVALID SAVE DATA', 1.2);
      return;
    }
    this.totalKos = data.progress.totalKos;
    this.xpTotal = data.progress.xpTotal;
    this.powerLevel = data.progress.powerLevel;
    this.xpIntoLevel = data.progress.xpIntoLevel;
    this.xpNeed = data.progress.xpNeed;
    this.bounty = data.progress.bounty;
    this.bossGear5Awakened = data.progress.bossGear5Awakened;
    this.clearedIslands = data.clearedIslands;
    this.bestScore = data.bestScore;
    this.reduceMotion = data.reduceMotion;
    this.qualitySetting = data.quality;
    this.qualityEffective = resolveQualityLevel(data.quality);
    this.audioSettings = data.audio;
    this.ordersSeen = data.ordersSeen;
    this.adventureLog = data.log;
    this.audio.setMuted(this.audioSettings.muted);
    this.audio.setMusicEnabled(this.audioSettings.music);
    this.audio.setSfxEnabled(this.audioSettings.sfx);
    this.cameraRig.setReduceMotion(this.reduceMotion);
    this.applyQualityProfile();
    this.player.applyPowerLevel(this.powerLevel);
    this.player.setMaxUnlockedGear(getMaxUnlockedGear(this.powerLevel, this.bossGear5Awakened));
    this.player.gear5Awakened = this.bossGear5Awakened && this.powerLevel < 8;
    this.setSaveText(exportSave());
    this.showToast('SAVE IMPORTED', 1.2);
  }

  private resetSave(): void {
    resetSave();
    this.totalKos = 0;
    this.xpTotal = 0;
    this.powerLevel = 1;
    this.xpIntoLevel = 0;
    this.xpNeed = xpForLevel(1);
    this.bounty = STARTING_BOUNTY;
    this.bossGear5Awakened = false;
    this.clearedIslands = [];
    this.bestScore = 0;
    this.adventureLog = emptyAdventureLog();
    this.audioSettings = { muted: false, music: true, sfx: true };
    this.audio.setMuted(false);
    this.audio.setMusicEnabled(true);
    this.audio.setSfxEnabled(true);
    this.reduceMotion = false;
    this.cameraRig.setReduceMotion(false);
    this.qualitySetting = 'auto';
    this.qualityEffective = resolveQualityLevel('auto');
    this.applyQualityProfile();
    this.rematchRush = false;
    this.rushTimeRemaining = 0;
    this.isRematchRun = false;
    this.rematchIsland = null;
    this.panel = null;
    this.storyCard = null;
    this.pendingBriefingIsland = null;
    this.ordersSeen = true;
    saveOrdersSeen(true);
    this.player.applyPowerLevel(1);
    this.player.setMaxUnlockedGear(1);
    this.showToast('SAVE RESET — NEW VOYAGE', 1.4);
    this.loadIsland(1);
  }

  private buildWantedRematch(): WantedRematch | null {
    const island = this.rematchIsland ?? this.currentIsland;
    const lore = ISLAND_LORE[island];
    if (!lore) return null;
    return {
      island,
      bossName: lore.bossName,
      epithet: lore.epithet,
      bountyBonus: Math.round(lore.recommendedBounty * 0.15),
      record: this.adventureLog.bossRecords[island],
      rushAvailable: this.clearedIslands.includes(island),
    };
  }

  private markIslandCleared(island: IslandId): void {
    this.clearedIslands = markClearedIsland(this.clearedIslands, island);
  }

  private saveBestScore(): void {
    this.bestScore = saveBestScore(this.bestScore, this.koCount);
  }

  // ------------------------------------------------------------ island flow

  private isTestMode(): boolean {
    return this.debugMode;
  }

  private handleStartIsland(island: IslandId): void {
    this.audio.unlock();
    if (this.screen === 'TITLE') {
      if (this.isTestMode()) {
        // Test/smoke runs skip cinematics and onboarding.
        if (island === 1) this.startVoyage('coldopen', 1, null);
        else this.loadIsland(island);
        return;
      }
      this.pendingBriefingIsland = island;
      this.panel = 'briefing';
      this.storyCard = this.buildBriefingCard(island);
      return;
    }
    this.loadIsland(island);
  }

  private buildBriefingCard(island: IslandId): StoryCard {
    const lore = ISLAND_LORE[island];
    return {
      kind: 'briefing',
      island,
      title: `${lore.routeName.toUpperCase()} — DEN DEN MUSHI BRIEFING`,
      message: `${lore.briefing} ${lore.threatDetail}`,
    };
  }

  private startRematch(island: IslandId, rush: boolean): void {
    if (rush && !this.clearedIslands.includes(island)) {
      this.showToast('CLEAR THIS ISLAND FIRST', 1.1);
      return;
    }
    this.rematchIsland = island;
    this.rematchRush = rush;
    this.rushTimeRemaining = rush ? RUSH_CAMP_TIME_LIMIT : 0;
    this.isRematchRun = true;
    this.panel = null;
    this.loadIsland(island);
    this.showToast(
      rush
        ? `BOUNTY RUSH — CLEAR ALL CAMPS IN ${RUSH_CAMP_TIME_LIMIT}s!`
        : `BOSS REMATCH — ${ISLAND_LORE[island].bossName.toUpperCase()}!`,
      2.0,
    );
  }

  private startBriefedIsland(): void {
    const island = this.pendingBriefingIsland;
    this.panel = null;
    this.storyCard = null;
    this.pendingBriefingIsland = null;
    if (island === null) return;
    if (island === 1) {
      this.startVoyage('coldopen', 1, null);
    } else {
      this.loadIsland(island);
    }
  }

  private startVoyage(mode: VoyageMode, targetIsland: IslandId, victory: VoyageVictoryData | null): void {
    const targetLevel = ISLAND_DATA[targetIsland];
    this.voyageMode = mode;
    this.voyageTargetIsland = targetIsland;
    this.screen = 'VOYAGE';
    this.hud.setVoyageMode();
    this.combat.reset();
    this.drainInputQueues();
    document.exitPointerLock?.();
    this.waterActive = false;
    this.voyage.start({
      mode,
      toIsland: targetIsland,
      toIslandName: targetLevel.name,
      theme: targetLevel.theme ?? 'dock',
      dock: getDockDef(targetLevel),
      victory,
      reduceMotion: this.reduceMotion,
      quality: this.qualityEffective,
    });
    this.audio.setVoyageAmbience(true);
  }

  private finishVoyage(): void {
    const mode = this.voyageMode;
    const target = this.voyageTargetIsland;
    this.voyageMode = null;
    this.voyageTargetIsland = null;
    this.voyage.stopSceneOnly();
    this.audio.setVoyageAmbience(false);
    if (mode === 'final') {
      this.screen = 'VICTORY';
      this.audio.setMusicFast(false);
      this.saveProgress();
      this.saveBestScore();
      document.exitPointerLock?.();
      // DECISION: the final ending card holds for 3 s, then returns to the title screen.
      if (this.finalReturnTimer !== null) window.clearTimeout(this.finalReturnTimer);
      this.finalReturnTimer = window.setTimeout(() => {
        this.finalReturnTimer = null;
        if (this.screen === 'VICTORY' && this.currentIsland === 6) this.returnToTitle();
      }, 3000);
      return;
    }
    if (target !== null) {
      this.loadIsland(target);
    } else {
      this.screen = 'TITLE';
    }
  }

  private drainInputQueues(): void {
    this.input.consumeLeftClick();
    this.input.consumeRightClick();
    this.touchQueue = emptyTouchQueue();
  }

  private returnToTitle(): void {
    if (this.voyage.active) {
      this.voyage.hide();
      this.voyageMode = null;
      this.voyageTargetIsland = null;
      this.audio.setVoyageAmbience(false);
    }
    if (this.finalReturnTimer !== null) {
      window.clearTimeout(this.finalReturnTimer);
      this.finalReturnTimer = null;
    }
    this.clearEnemies();
    this.clearTransients();
    this.combat.reset();
    this.haki.reset();
    this.player.reset(this.level.playerSpawn);
    this.releaseGate();
    this.toastMessage = null;
    this.toastTimer = 0;
    this.toastHold = 0;
    this.touchQueue = emptyTouchQueue();
    this.screen = 'TITLE';
    this.waterActive = false;
    this.rematchRush = false;
    this.rushTimeRemaining = 0;
    this.isRematchRun = false;
    this.rematchIsland = null;
    this.panel = null;
    this.storyCard = null;
    this.pendingBriefingIsland = null;
    this.audio.setMusicFast(false);
    document.exitPointerLock?.();
  }

  private releaseGate(): void {
    this.gateLocked = false;
    this.bossFightStarted = false;
    this.arena?.setGateLocked(false);
    this.activeObstacles = this.level.obstacles;
  }

  /** End a boss fight without a win (defeat or water rescue outside the arena). */
  private resetBossFight(resetBoss: boolean): void {
    this.releaseGate();
    this.audio.setMusicFast(false);
    if (resetBoss && this.activeBoss && this.activeBoss.alive) {
      this.activeBoss.respawn();
      this.activeBoss.dormant = true;
    }
  }

  private enterDefeat(): void {
    if (this.pvpMode) {
      this.player.reset(this.level.playerSpawn);
      this.player.applyPowerLevel(this.powerLevel);
      this.showToast('RESPAWN', 1.0);
      return;
    }
    this.screen = 'DEFEAT';
    this.releaseGate();
    this.audio.setMusicFast(false);
    this.audio.setVoyageAmbience(false);
    document.exitPointerLock?.();
    this.saveBestScore();
    this.saveProgress();
  }

  private loadIsland(island: IslandId): void {
    this.audio.unlock();
    this.audio.setMusicFast(false);
    this.audio.setVoyageAmbience(false);
    this.currentIsland = island;
    this.level = ISLAND_DATA[island];

    // Free everything owned by the previous island before building the new one.
    if (this.arena) {
      this.arena.dispose();
      this.arena = null;
    }
    this.clearEnemies();
    this.clearTransients();
    this.combat.reset();
    this.haki.reset();
    this.drainInputQueues();

    this.arena = buildArena(this.scene, this.level, this.qualityEffective);
    this.activeObstacles = this.level.obstacles;

    this.armorHintTimer = 0;
    this.lockedEnemy = null;
    this.activeBoss = null;
    this.bossFightStarted = false;
    this.gateLocked = false;
    this.bossGateHinted = false;
    this.waterActive = false;
    this.waterTimer = 0;
    this.rescueQueued = false;
    this.islandRunTime = 0;
    this.islandHitsTaken = 0;
    this.signatureFinisherCooldown = 0;
    this.bossFightTime = 0;
    this.bossHitsTaken = 0;
    this.rematchIsland = island;
    if (!this.isRematchRun) this.rematchRush = false;
    this.player.reset(this.level.playerSpawn);
    this.player.applyPowerLevel(this.powerLevel);
    this.player.setMaxUnlockedGear(getMaxUnlockedGear(this.powerLevel, this.bossGear5Awakened));
    this.player.gear5Awakened = this.bossGear5Awakened && this.powerLevel < 8;
    this.lastSafeGround.copy(this.player.position);
    this.touchQueue = emptyTouchQueue();
    this.koCount = 0;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.xpGainedThisIsland = 0;
    this.islandStartBounty = this.bounty;
    this.campClearedAnnounced.clear();
    this.alertedBroadcast = new WeakMap();
    this.farTimers = new WeakMap();
    this.screen = 'PLAYING';
    this.autoQualityAnchor = 0;
    this.autoQualityFrames = 0;
    this.haki.reset();

    this.spawnEncounters();
    this.arena.updateShadow(this.player.position);

    const campCount = this.level.camps?.length ?? 0;
    const bossName = this.getActiveBossName();
    this.showToast(`ISLAND ${island} — CLEAR ${campCount} CAMPS & DEFEAT ${bossName}`, 2.2);
    this.announceIslandLore(island);
  }

  private announceIslandLore(island: IslandId): void {
    const lore = ISLAND_LORE[island];
    if (island === 3) {
      if (!this.adventureLog.waterHintSeen) {
        this.adventureLog.waterHintSeen = true;
        saveAdventureLog(this.adventureLog);
        this.toastHold = Math.max(this.toastHold, 2.6);
        this.showToast('SEA-PRISM NETS! DEVIL FRUIT USERS CAN\'T SWIM — STAY ON THE PLATFORMS!', 2.8);
      } else {
        this.showToast('SEA-PRISM NETS — STAY OFF THE WATER!', 1.8);
      }
    } else if (island === 5) {
      this.showToast(`${lore.threat} LIGHTNING? RUBBER!`, 2.2);
    } else {
      this.showToast(lore.threatDetail, 2.4);
    }
  }

  private getActiveBossName(): string {
    const boss: Boss | null = this.activeBoss;
    return boss ? boss.displayName : 'BOSS';
  }

  private togglePause(): void {
    if (this.screen === 'PLAYING') {
      this.screen = 'PAUSED';
      document.exitPointerLock?.();
    } else if (this.screen === 'PAUSED') {
      this.screen = 'PLAYING';
    }
  }

  // -------------------------------------------------------------- encounter

  private clearEnemies(): void {
    for (const e of this.enemies) {
      removeAndDispose(e.root);
    }
    this.enemies.length = 0;
    this.lockedEnemy = null;
    this.activeBoss = null;
    this.bossFightStarted = false;
    this.gateLocked = false;
    this.arena?.setGateLocked(false);
    this.alertedBroadcast = new WeakMap();
    this.farTimers = new WeakMap();
  }

  // DECISION: finite camp encounters replace infinite respawns; hard mode adds one extra enemy per camp.
  private spawnEncounters(): void {
    this.clearEnemies();
    this.audio.setMusicFast(false);

    const campList = this.level.camps ?? [];
    const baseY = this.level.hazard === 'water' ? this.level.floorY + 1.2 : this.level.floorY;

    for (const camp of campList) {
      const defs = [...camp.enemies];
      // DECISION: Hard mode adds one campmate (HP x1.35, windup/recover x0.8 = max 1.25x faster) instead of extra speed.
      // Hard mode adds one campmate instead of speeding enemies past 1.25x.
      if (this.difficulty === 'hard' && defs.length > 0) {
        const extra = defs[0];
        defs.push({
          kind: extra.kind,
          offset: {
            x: Math.max(-camp.radius + 1, Math.min(camp.radius - 1, -extra.offset.x + 1.5)),
            z: Math.max(-camp.radius + 1, Math.min(camp.radius - 1, -extra.offset.z - 1.5)),
          },
        });
      }
      defs.forEach((def, index) => {
        const off = def.offset;
        this.addEnemy({
          id: `${camp.id}_${index}_${def.kind}`,
          x: camp.center.x + off.x,
          y: camp.center.y + (off.y ?? 0),
          z: camp.center.z + off.z,
          kind: def.kind,
          campId: camp.id,
        });
      });
    }

    const arenaDef = this.level.bossArena;
    if (arenaDef) {
      const off = arenaDef.boss.offset;
      const boss = this.addEnemy({
        id: `boss_${this.currentIsland}_${arenaDef.boss.kind}`,
        x: arenaDef.center.x + off.x,
        y: baseY + (off.y ?? 0),
        z: arenaDef.center.z + off.z,
        kind: arenaDef.boss.kind,
      });
      if (boss && isBossKind(boss.kind)) {
        boss.isBoss = true;
        boss.dormant = true;
        boss.willpower = Infinity;
      }
    }

    this.spawnGraceTimer = 1.2;
  }

  private callMarineReinforcements(caller: Enemy): void {
    if (this.spawnGraceTimer > 0 || this.marineReinforcementsCalled.has(caller)) return;
    // Reinforcements cannot call more reinforcements (prevents an endless alert chain).
    if (caller.id.includes('_reinforcement_')) return;
    if (!caller.campId || caller.kind !== 'marine_grunt' && caller.kind !== 'shield_guard' && caller.kind !== 'marine_captain') return;
    const camp = this.level.camps?.find((c) => c.id === caller.campId);
    if (!camp) return;
    this.marineReinforcementsCalled.add(caller);
    const count = this.difficulty === 'hard' ? 2 : 1;
    for (let i = 0; i < count; i += 1) {
      this.addEnemy({
        id: `${caller.id}_reinforcement_${i}_marine_grunt`,
        x: camp.center.x + (i === 0 ? 3 : -3),
        y: camp.center.y,
        z: camp.center.z + 3,
        kind: 'marine_grunt',
        campId: camp.id,
      }).alert();
    }
    this.showToast('MARINES CALLED REINFORCEMENTS!', 1.2);
  }

  private addEnemy(spawn: SpawnDef): Enemy {
    const e = this.createEnemy(spawn);
    if (spawn.campId) e.campId = spawn.campId;
    this.enemies.push(e);
    this.particles.spawnBurst(
      new THREE.Vector3(spawn.x, spawn.y + 1, spawn.z),
      10,
      isBossKind(spawn.kind) ? '#f97316' : '#93c5fd',
      4.5,
      0.95,
    );
    return e;
  }

  private createBoss(spawn: SpawnDef): Boss {
    const game = this;
    return createBossForGame(
      {
        scene: this.scene,
        level: this.level,
        audio: this.audio,
        cameraRig: this.cameraRig,
        particles: this.particles,
        player: this.player,
        get toastHold() {
          return game.toastHold;
        },
        set toastHold(value: number) {
          game.toastHold = value;
        },
        get activeBoss() {
          return game.activeBoss;
        },
        set activeBoss(value: Boss | null) {
          game.activeBoss = value;
        },
        showToast: (text, duration) => game.showToast(text, duration),
        awakenGear5: () => game.awakenGear5(),
        applyBossDifficulty: (boss, baseHp) => game.applyBossDifficulty(boss, baseHp),
      },
      spawn,
    );
  }

  public applyBossDifficulty(boss: Boss, baseHp: number): void {
    const hard = this.difficulty === 'hard';
    boss.maxHp = Math.round(baseHp * (hard ? 1.35 : 1));
    boss.hp = boss.maxHp;
    boss.isBoss = true;
    boss.dormant = true;
    boss.willpower = Infinity;
    if (hard) {
      // Tempo cap: at most 1.25x faster windup/recovery; kept across respawns.
      boss.applyTempoScale(0.8);
    }
  }

  private createEnemy(spawn: SpawnDef): Enemy {
    if (isBossKind(spawn.kind)) {
      return this.createBoss(spawn);
    }

    const scene = this.scene;
    let enemy: Enemy;
    switch (spawn.kind) {
      case 'shield_guard':
        enemy = new ShieldGuard(scene, spawn.id, spawn);
        break;
      case 'clown_pirate':
        enemy = new ClownPirate(scene, spawn.id, spawn, (origin, vel) => {
          const proj = new Projectile(scene, origin, vel, 13, 'knife');
          this.projectiles.push(proj);
          this.audio.playKnifeThrow();
        });
        break;
      case 'cannon_crew':
        enemy = new CannonCrew(scene, spawn.id, spawn, (origin, vel) => {
          const proj = new Projectile(scene, origin, vel, 18, 'cannonball');
          this.projectiles.push(proj);
          this.audio.playCannonFire();
        });
        break;
      case 'blade_assassin':
        enemy = new BladeAssassin(scene, spawn.id, spawn);
        break;
      case 'seastone_hunter':
        enemy = new SeastoneHunter(scene, spawn.id, spawn);
        break;
      case 'fishman_brawler':
        enemy = new FishmanBrawler(scene, spawn.id, spawn);
        break;
      case 'marine_grunt':
        enemy = new MarineGrunt(scene, spawn.id, spawn);
        break;
      default:
        throw new Error(`Unknown enemy kind: ${spawn.kind}`);
    }

    if (this.difficulty === 'hard') {
      enemy.maxHp = Math.round(enemy.maxHp * 1.35);
      enemy.hp = enemy.maxHp;
      // Tempo cap: no faster than 1.25x; kept across respawns.
      enemy.applyTempoScale(0.8);
    }
    return enemy;
  }

  // ------------------------------------------------------------ progression

  private tryLevelUpFromXp(): void {
    const levelBefore = this.powerLevel;
    const unlocked: string[] = [];

    while (this.powerLevel < MAX_LEVEL && this.xpIntoLevel >= xpForLevel(this.powerLevel)) {
      this.xpIntoLevel -= xpForLevel(this.powerLevel);
      this.powerLevel += 1;
      for (const g of [2, 3, 4, 5] as GearLevel[]) {
        if (gearUnlockLevel(g) === this.powerLevel) unlocked.push(gearLabel(g));
      }
    }

    if (this.powerLevel >= MAX_LEVEL) {
      this.xpNeed = xpForLevel(MAX_LEVEL);
      this.xpIntoLevel = Math.min(this.xpIntoLevel, this.xpNeed);
    } else {
      this.xpNeed = xpForLevel(this.powerLevel);
    }

    if (this.powerLevel > levelBefore) {
      this.player.applyPowerLevel(this.powerLevel, true);
      const unlockedGear = getMaxUnlockedGear(this.powerLevel, this.bossGear5Awakened);
      this.player.setMaxUnlockedGear(unlockedGear);
      this.audio.playGearSwitch(unlockedGear);
      this.toastHold = 2.0;
      const unlockText = unlocked.length
        ? ` — ${unlocked.join(' & ')} UNLOCKED!`
        : this.powerLevel >= MAX_LEVEL
          ? ' — MAX LEVEL!'
          : ' — STRONGER!';
      this.showToast(`LEVEL UP! LV ${this.powerLevel}${unlockText}`, 2.2);
    }
  }

  private registerKo(
    enemy: Enemy,
    opts: { sneak: boolean; attackKind: AttackKind | 'reflect' | 'conqueror' },
  ): void {
    this.koCount += 1;
    this.totalKos += 1;
    this.saveBestScore();

    const conqueror = opts.attackKind === 'conqueror';
    const comboRank = this.getComboRank();
    const gain = computeXpGain({
      kind: enemy.kind,
      playerLevel: this.powerLevel,
      comboRank: conqueror ? 'C' : comboRank,
      perfectDodge: !conqueror && this.player.perfectDodgeRecentTimer > 0,
      reflected: opts.attackKind === 'reflect',
      sneak: opts.sneak,
      conquerorKo: conqueror,
    }).final;

    this.xpTotal += gain;
    this.xpIntoLevel += gain;
    this.xpGainedThisIsland += gain;
    this.bounty = bountyForXp(this.xpTotal);

    this.audio.playKo();
    this.spawnFloatingText(enemy.position, enemy.height + 0.9, 'K.O.!', '#fde047', 1.0);
    this.spawnFloatingText(enemy.position, enemy.height + 1.75, `+${gain} XP`, ENEMY_COLOR[enemy.kind] ?? '#a7f3d0', 1.15);

    this.tryLevelUpFromXp();
    this.saveProgress();

    if (this.lockedEnemy === enemy) {
      this.lockedEnemy = findNearestAliveEnemy(this.enemies, this.player.position);
    }

    if (isBossKind(enemy.kind)) {
      this.bossRanks.set(enemy, Math.max(this.comboCount, this.bossRanks.get(enemy) ?? 0));
      this.handleIslandVictory();
      return;
    }

    // Finite camps: announce when the last campmate falls.
    if (
      enemy.campId &&
      !this.campClearedAnnounced.has(enemy.campId) &&
      isCampCleared(this.enemies, enemy.campId)
    ) {
      this.campClearedAnnounced.add(enemy.campId);
      const cleared = countClearedCamps(this.enemies, this.level);
      const total = this.level.camps?.length ?? 0;
      this.toastHold = Math.max(this.toastHold, 0.6);
      this.showToast(`CAMP CLEARED! ${cleared} / ${total}`, 1.3);
    }

    if (this.screen === 'PLAYING') {
      const pickupChance = this.difficulty === 'hard' ? 0.22 : 0.38;
      if (Math.random() < pickupChance) {
        const kind = Math.random() < 0.35 ? 'big' : 'small';
        this.pickups.push(new MeatPickup(this.scene, enemy.position, kind));
      }
    }
  }

  private handleIslandVictory(): void {
    const defeatedBoss = this.activeBoss;
    this.activeBoss = null;
    this.releaseGate();
    this.waterActive = false;
    this.audio.setMusicFast(false);
    this.markIslandCleared(this.currentIsland);
    this.recordBossClear(defeatedBoss);
    this.saveProgress();
    this.saveBestScore();
    this.particles.spawnBurst(
      new THREE.Vector3(this.player.position.x, this.player.position.y + 1.5, this.player.position.z),
      28,
      '#fde047',
      10,
      1.3,
    );

    const final = this.currentIsland === 6;
    const targetIsland: IslandId = final ? 6 : ((this.currentIsland + 1) as IslandId);
    const victory: VoyageVictoryData = {
      island: this.currentIsland,
      title: final ? 'KING OF THE SEAS!' : `ISLAND ${this.currentIsland} CLEAR!`,
      koCount: this.koCount,
      bestKo: Math.max(this.bestScore, this.koCount),
      xpGain: this.xpGainedThisIsland,
      bounty: this.bounty,
      bountyGain: Math.max(0, this.bounty - this.islandStartBounty),
    };
    this.startVoyage(final ? 'final' : 'next', targetIsland, victory);
  }

  private recordBossClear(defeatedBoss: Boss | null): void {
    const island = this.currentIsland;
    const lore = ISLAND_LORE[island];
    const timeSeconds = Math.max(0.1, this.bossFightTime > 0 ? this.bossFightTime : this.islandRunTime);
    const combo = Math.max(this.comboCount, defeatedBoss ? (this.bossRanks.get(defeatedBoss) ?? 0) : 0);
    const noHit = this.bossHitsTaken === 0;
    const timeScore = timeSeconds <= 25 ? 3 : timeSeconds <= 50 ? 2 : timeSeconds <= 90 ? 1 : 0;
    const comboScore = combo >= 30 ? 3 : combo >= 20 ? 2 : combo >= 10 ? 1 : 0;
    const rank: BossRecordRank['rank'] = noHit && timeScore >= 2 && comboScore >= 2
      ? 'S'
      : timeScore >= 2 && comboScore >= 2
        ? 'A'
        : timeScore >= 1 || comboScore >= 1
          ? 'B'
          : 'C';
    const bonus = Math.round(lore.recommendedBounty * (rank === 'S' ? 0.15 : rank === 'A' ? 0.1 : rank === 'B' ? 0.05 : 0.02));
    const previous = this.adventureLog.bossRecords[island];
    const best = previous && this.rankValue(previous.rank) > this.rankValue(rank) ? previous.rank : rank;
    this.adventureLog.bossRecords[island] = {
      timeSeconds: previous ? Math.min(previous.timeSeconds, timeSeconds) : timeSeconds,
      combo: Math.max(previous?.combo ?? 0, combo),
      noHit: Boolean(previous?.noHit) || noHit,
      rank: best,
      bountyBonus: Math.max(previous?.bountyBonus ?? 0, bonus),
      wins: (previous?.wins ?? 0) + 1,
    };
    this.adventureLog.bestCombo = Math.max(this.adventureLog.bestCombo, combo);
    this.adventureLog.bestTimeSeconds = this.adventureLog.bestTimeSeconds === null
      ? timeSeconds
      : Math.min(this.adventureLog.bestTimeSeconds, timeSeconds);
    if (this.isRematchRun) {
      this.adventureLog.rematchWins += 1;
      this.bounty += bonus;
      this.showToast(`${rank} RANK REMATCH! +${formatBounty(bonus)}`, 1.8);
    } else {
      this.bounty += bonus;
    }
    this.bossFightTime = 0;
    this.bossHitsTaken = 0;
    this.rematchRush = false;
    this.rushTimeRemaining = 0;
    this.isRematchRun = false;
    saveAdventureLog(this.adventureLog);
    this.saveProgress();
  }

  private rankValue(rank: BossRecordRank['rank']): number {
    return rank === 'S' ? 4 : rank === 'A' ? 3 : rank === 'B' ? 2 : 1;
  }

  private trySetGear(gear: GearLevel): void {
    if (!this.player.isGearUnlocked(gear)) {
      this.showToast(`GEAR ${gear} LOCKED — REACH LV ${gearUnlockLevel(gear)}`, 1.15);
      return;
    }
    if (gear !== 1 && this.player.seastoneLockTimer > 0) {
      this.showToast(`SEASTONE LOCKED — ${this.player.seastoneLockTimer.toFixed(1)}s`, 0.9);
      return;
    }
    if (gear !== 1 && this.player.tarnishedTimer > 0) {
      this.showToast(`TARNISHED — NO GEARS FOR ${this.player.tarnishedTimer.toFixed(1)}s`, 1.0);
      return;
    }
    if (this.player.gear3WeakTimer > 0 && gear !== this.player.gear) {
      this.showToast('SHRUNKEN LEGS — NO GEAR SWAP YET!', 0.9);
      return;
    }
    if (gear !== 1 && this.player.gear5ExhaustTimer > 0) {
      this.showToast('TOO HUNGRY — EAT SOME MEAT FIRST!', 0.9);
      return;
    }
    this.player.setGear(gear);
  }

  public awakenGear5(): void {
    if (this.bossGear5Awakened || this.player.isGearUnlocked(5)) return;
    this.bossGear5Awakened = true;
    this.player.gear5Awakened = true;
    this.player.setMaxUnlockedGear(5);
    this.player.stamina = Math.max(this.player.stamina, 60);
    this.toastHold = 2.0;
    this.audio.playGearSwitch(5);
    this.particles.spawnBurst(
      new THREE.Vector3(this.player.position.x, this.player.position.y + 1.1, this.player.position.z),
      28,
      '#f8fafc',
      9,
      1.3,
    );
    this.showToast('GEAR 5 AWAKENED! PRESS 5 BEFORE THE PHASE 3 SHIELD!', 2.4);
  }

  // ---------------------------------------------------------------- combat

  /** Signature Luffy-style finisher per Gear (cosmetic FX; damage via Player attacks). */
  private triggerSignatureFinisher(): void {
    this.haki.triggerSignatureFinisher();
  }

  private triggerHakiBurst(): void {
    this.haki.triggerConquerorBurst();
  }

  private triggerRocket(): void {
    if (this.lockedEnemy && this.lockedEnemy.alive) {
      this.player.tryRocket(
        new THREE.Vector3(
          this.lockedEnemy.position.x,
          this.lockedEnemy.position.y + 1.2,
          this.lockedEnemy.position.z,
        ),
      );
      return;
    }

    // Only grapple pillars in front of Luffy and within reach; otherwise fire forward.
    const maxRocketRangeSq = 18 * 18;
    let bestPos: THREE.Vector3 | null = null;
    let bestDist = Infinity;
    for (const ob of this.level.obstacles) {
      if (ob.kind !== 'pillar') continue;
      const dx = ob.x - this.player.position.x;
      const dz = ob.z - this.player.position.z;
      const distSq = dx * dx + dz * dz;
      if (distSq > maxRocketRangeSq || distSq < 0.01) continue;
      const dist = Math.sqrt(distSq);
      if ((dx * this.tmpForward.x + dz * this.tmpForward.z) / dist < 0.2) continue;
      if (distSq < bestDist) {
        bestDist = distSq;
        bestPos = new THREE.Vector3(ob.x, ob.y + ob.height + 0.3, ob.z);
      }
    }
    if (bestPos) {
      this.player.tryRocket(bestPos);
    } else {
      this.player.tryRocket(
        this.player.position.clone().addScaledVector(this.tmpForward, 10).setY(this.player.position.y + 1.5),
      );
    }
  }

  private buildMinimap(objective: { x: number; z: number; label: string } | null): MinimapData {
    this.minimapCampsPool.length = 0;
    const camps = this.minimapCampsPool;
    for (const c of this.level.camps ?? []) {
      camps.push({
        id: c.id,
        x: c.center.x,
        z: c.center.z,
        radius: c.radius,
        state: getCampMapState(this.enemies, c.id),
      });
    }
    const dock = this.level.dock?.position ?? { x: this.player.position.x, z: 44 };
    const bossDef = this.level.bossArena;
    const boss = bossDef
      ? {
          x: bossDef.center.x,
          z: bossDef.center.z,
          name: this.activeBoss?.displayName ?? 'BOSS',
          active: this.gateLocked && Boolean(this.activeBoss?.alive),
          defeated: !this.activeBoss || !this.activeBoss.alive,
        }
      : null;
    return {
      size: this.level.size ?? 100,
      dock: { x: dock.x, z: dock.z },
      player: { x: this.player.position.x, z: this.player.position.z },
      camps,
      boss,
      objective,
    };
  }

  public showToast(text: string, duration: number): void {
    this.toastMessage = text;
    this.toastTimer = Math.max(duration, this.toastTimer);
  }

  /** Cosmetic Haki moments only — no new power stats or power creep. */
  private recordHakiMoment(kind: HakiMomentKind, origin?: THREE.Vector3): void {
    this.haki.recordMoment(kind, origin);
  }

  private spawnFloatingText(
    origin: THREE.Vector3,
    heightOffset: number,
    text: string,
    color: string,
    life: number,
  ): void {
    this.floatingTexts.push({
      world: new THREE.Vector3(origin.x, origin.y + heightOffset, origin.z),
      text,
      color,
      age: 0,
      life,
    });
    if (this.floatingTexts.length > 32) {
      this.floatingTexts.shift();
    }
  }

  // DECISION: combo ranks C/B/A/S at 0/10/20/30 hits; XP uses rank at the kill.
  private getComboRank(): string {
    const c = this.comboCount;
    if (c >= 30) return 'S';
    if (c >= 20) return 'A';
    if (c >= 10) return 'B';
    return 'C';
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.applyRendererResolution();
    this.cameraRig.setAspect(w / h);
    this.voyage.setAspect(w / h);
  };

  private toggleLockOn(): void {
    if (this.lockedEnemy && this.lockedEnemy.alive) {
      this.lockedEnemy.setLocked(false);
      this.lockedEnemy = null;
      return;
    }
    const closest = findNearestAliveEnemy(this.enemies, this.player.position);
    if (closest) {
      if (this.lockedEnemy) this.lockedEnemy.setLocked(false);
      this.lockedEnemy = closest;
      closest.setLocked(true);
    }
  }

  private clearTransients(): void {
    for (const p of this.projectiles) p.dispose(this.scene);
    this.projectiles.length = 0;
    for (const m of this.pickups) m.dispose(this.scene);
    this.pickups.length = 0;
    this.floatingTexts.length = 0;
  }

  private computeAttackDir(): THREE.Vector3 {
    if (this.lockedEnemy && this.lockedEnemy.alive) {
      this.tmpAttackDir.subVectors(this.lockedEnemy.position, this.player.position);
      this.tmpAttackDir.y = 0;
      if (this.tmpAttackDir.lengthSq() >= 0.01) return this.tmpAttackDir;
    }
    return this.tmpAttackDir.copy(this.tmpForward);
  }

  // ------------------------------------------------------------ water hazard

  private isSafeGround(): boolean {
    if (!this.player.grounded) return false;
    if (this.level.hazard === 'water') {
      return this.player.position.y > this.level.floorY + 0.5;
    }
    return isSafeGroundAt(this.player.position.x, this.player.position.z, this.level);
  }

  private isOverWater(): boolean {
    if (this.level.hazard === 'water') {
      return this.player.position.y <= this.level.floorY + 0.12;
    }
    if (isSafeGroundAt(this.player.position.x, this.player.position.z, this.level)) return false;
    return this.player.position.y <= this.level.floorY + 0.35 && this.player.velocity.y <= 1;
  }

  private startWaterHazard(): void {
    this.waterActive = true;
    this.waterTimer = 0;
    this.rescueQueued = false;
    this.audio.playSeastone();
    this.particles.spawnBurst(
      new THREE.Vector3(this.player.position.x, this.level.floorY + 0.2, this.player.position.z),
      16,
      '#38bdf8',
      6,
      1.0,
    );
    this.showToast('SPLASH! Devil Fruit weakness — press X to RESCUE!', 1.5);
  }

  private resolveWaterHazard(rescuedByPlayer: boolean): void {
    // DECISION: water rescue costs 10 HP, timer timeout costs 25 HP; HP floors at 1 (never instant death).
    const loss = rescuedByPlayer ? 10 : 25; // 1 heart-equivalent for rescue, larger on timeout
    // Never instant death from water: leave at least 1 HP.
    this.player.hp = Math.max(1, this.player.hp - loss);
    this.player.position.copy(this.lastSafeGround);
    this.player.position.y = this.lastSafeGround.y;
    this.player.velocity.set(0, 0, 0);
    this.waterActive = false;
    this.waterTimer = 0;
    this.rescueQueued = false;
    // DECISION: a water rescue that returns Luffy outside a locked boss arena ends the fight, resets the boss, and opens the gate so it never soft-locks.
    if (this.bossFightStarted && this.level.bossArena) {
      const ba = this.level.bossArena;
      const safeDist = Math.hypot(this.lastSafeGround.x - ba.center.x, this.lastSafeGround.z - ba.center.z);
      if (safeDist > ba.triggerRadius) {
        this.resetBossFight(true);
      }
    }
    this.particles.spawnBurst(this.lastSafeGround, 12, '#bae6fd', 5, 0.9);
    this.showToast(
      rescuedByPlayer ? `RESCUED! -${loss} HP` : `WASHED ASHORE! -${loss} HP`,
      1.3,
    );
    this.saveProgress();
  }

  // ------------------------------------------------------------- main loop

  private fixedUpdate = (dt: number): void => {
    this.simTime += dt;
    const touchQueue = this.touchQueue;
    this.touchQueue = resetTouchQueue(this.touchQueueSpare);
    this.touchQueueSpare = touchQueue;

    // Voyage mode owns the whole step until the director finishes.
    if (this.screen === 'VOYAGE') {
      const skipHeld = this.input.isDown('Space') || this.input.isDown('Enter');
      this.voyage.update(dt, skipHeld);
      if (this.voyage.finished) {
        this.finishVoyage();
      }
      this.input.endFixedStep();
      return;
    }

    const mouse = this.input.consumeMouseDelta();
    if (this.screen === 'PLAYING') {
      this.cameraRig.applyMouseLook(mouse.dx, mouse.dy);
    }

    if (this.input.wasJustPressed('KeyM')) {
      this.audioSettings = { ...this.audioSettings, muted: !this.audioSettings.muted };
      this.audio.setMuted(this.audioSettings.muted);
      saveAudioSettings(this.audioSettings);
      this.showToast(this.audioSettings.muted ? 'MASTER SOUND OFF' : 'MASTER SOUND ON', 0.7);
    }

    // R restarts ONLY on Defeat or Victory (final) screens.
    if (
      this.input.wasJustPressed('KeyR') &&
      (this.screen === 'DEFEAT' || this.screen === 'VICTORY')
    ) {
      this.loadIsland(this.currentIsland);
      this.input.endFixedStep();
      return;
    }

    if (
      this.input.wasJustPressed('KeyP') &&
      !this.panel &&
      (this.screen === 'PLAYING' || this.screen === 'PAUSED')
    ) {
      this.togglePause();
    }

    if (this.input.wasJustPressed('Escape') && this.panel) {
      this.closePanel();
      this.input.endFixedStep();
      return;
    }

    if (this.screen === 'TITLE') {
      this.drainInputQueues();
      // Gentle scenic orbit camera on the title screen
      this.cameraRig.yaw += dt * 0.16;
      this.cameraRig.update(
        dt,
        this.player.position,
        null,
        this.level.arenaRadius,
        this.level.floorY,
        this.activeObstacles,
      );
      this.arena?.updateShadow(this.player.position);
      this.input.endFixedStep();
      return;
    }

    if (this.screen === 'PAUSED') {
      this.drainInputQueues();
      this.input.endFixedStep();
      return;
    }

    if (this.screen === 'DEFEAT' || this.screen === 'VICTORY') {
      this.drainInputQueues();
      this.input.endFixedStep();
      return;
    }

    // ---- PLAYING ----
    this.islandRunTime += dt;
    if (this.bossFightStarted) this.bossFightTime += dt;

    if (this.input.wasJustPressed('KeyQ') || touchQueue.lock) {
      this.toggleLockOn();
    }

    if (this.signatureFinisherCooldown > 0) {
      this.signatureFinisherCooldown = Math.max(0, this.signatureFinisherCooldown - dt);
    }
    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
      if (this.toastTimer === 0) this.toastMessage = null;
    }
    if (this.toastHold > 0) this.toastHold = Math.max(0, this.toastHold - dt);
    if (this.armorHintTimer > 0) this.armorHintTimer = Math.max(0, this.armorHintTimer - dt);

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.comboCount = 0;
      }
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const f = this.floatingTexts[i];
      f.age += dt;
      f.world.y += dt * 1.3;
      if (f.age >= f.life) this.floatingTexts.splice(i, 1);
    }

    this.haki.update(dt);

    if (this.combat.tickHitStop(dt)) {
      this.particles.update(dt * 0.35);
      this.cameraRig.update(
        dt,
        this.player.position,
        this.lockedEnemy && this.lockedEnemy.alive ? this.lockedEnemy.position : null,
        this.level.arenaRadius,
        this.level.floorY,
        this.activeObstacles,
      );
      this.drainInputQueues();
      this.input.endFixedStep();
      return;
    }

    this.cameraRig.getForwardXZ(this.tmpForward);
    this.cameraRig.getRightXZ(this.tmpRight);
    this.tmpMove.set(0, 0, 0);

    if (!this.waterActive) {
      if (this.input.isDown('KeyW') || this.input.isDown('ArrowUp')) this.tmpMove.add(this.tmpForward);
      if (this.input.isDown('KeyS') || this.input.isDown('ArrowDown')) this.tmpMove.sub(this.tmpForward);
      if (this.input.isDown('KeyD') || this.input.isDown('ArrowRight')) this.tmpMove.add(this.tmpRight);
      if (this.input.isDown('KeyA') || this.input.isDown('ArrowLeft')) this.tmpMove.sub(this.tmpRight);
      if (Math.abs(this.touch.moveX) > 0.08 || Math.abs(this.touch.moveY) > 0.08) {
        this.tmpMove.addScaledVector(this.tmpRight, this.touch.moveX);
        this.tmpMove.addScaledVector(this.tmpForward, this.touch.moveY);
      }
      if (this.tmpMove.lengthSq() > 0.001) this.tmpMove.normalize();
    }

    const jumpPressed = !this.waterActive && (this.input.wasJustPressed('Space') || touchQueue.jump);
    const dashPressed =
      !this.waterActive &&
      (this.input.wasJustPressed('ShiftLeft') || this.input.wasJustPressed('ShiftRight') || touchQueue.dash);
    const pistolPressed =
      !this.waterActive &&
      (this.input.wasJustPressed('KeyJ') || this.input.consumeLeftClick() || touchQueue.pistol);
    const gatlingPressed =
      !this.waterActive &&
      (this.input.wasJustPressed('KeyK') || this.input.consumeRightClick() || touchQueue.gatling);
    const bazookaPressed = !this.waterActive && (this.input.wasJustPressed('KeyL') || touchQueue.bazooka);
    const finisherPressed = !this.waterActive && this.input.wasJustPressed('KeyV');
    const hakiPressed = !this.waterActive && (this.input.wasJustPressed('KeyE') || touchQueue.haki);
    const rocketPressed = !this.waterActive && (this.input.wasJustPressed('KeyF') || touchQueue.rocket);
    const balloonPressed = !this.waterActive && (this.input.wasJustPressed('KeyB') || touchQueue.balloon);
    const rescuePressed = this.input.wasJustPressed('KeyX') || this.rescueQueued;
    this.rescueQueued = false;

    if (!this.waterActive) {
      if (touchQueue.gear) {
        this.trySetGear(touchQueue.gear);
      }
      if (this.input.wasJustPressed('Digit1')) this.trySetGear(1);
      else if (this.input.wasJustPressed('Digit2')) this.trySetGear(2);
      else if (this.input.wasJustPressed('Digit3')) this.trySetGear(3);
      else if (this.input.wasJustPressed('Digit4')) this.trySetGear(4);
      else if (this.input.wasJustPressed('Digit5')) this.trySetGear(5);

      if (this.input.wasJustPressed('KeyG') || touchQueue.stance) {
        if (this.player.gear === 4) {
          this.player.cycleGear4Stance();
        } else {
          this.showToast('STANCE — GEAR 4 ONLY', 0.9);
        }
      }
      if (this.input.wasJustPressed('KeyH') || touchQueue.armament) {
        const on = this.player.toggleArmament();
        this.showToast(on ? 'ARMAMENT HARDENING ON — +25% DMG, BYPASS SEASTONE ARMOR' : 'ARMAMENT HARDENING OFF', 1.2);
      }

      if (rocketPressed) {
        this.audio.unlock();
        this.triggerRocket();
      }
      if (balloonPressed) {
        this.audio.unlock();
        this.player.tryBalloon();
      }
      if (dashPressed) {
        const dashed = this.player.tryDash(this.tmpMove);
        if (dashed) {
          const dodged = this.enemies.some(
            (e) =>
              e.alive &&
              e.sm.state === 'WINDUP' &&
              e.position.distanceToSquared(this.player.position) <= 5.2 * 5.2,
          );
          if (dodged) {
            this.player.grantPerfectDodge();
            this.audio.playPerfectDodge();
            this.recordHakiMoment('observation');
            this.spawnFloatingText(this.player.position, 2.2, 'PERFECT DODGE!', '#67e8f9', 0.95);
            this.showToast('PERFECT DODGE!', 1.0);
          }
        }
      }
      if (hakiPressed) {
        this.audio.unlock();
        this.triggerHakiBurst();
      } else if (finisherPressed) {
        this.audio.unlock();
        this.triggerSignatureFinisher();
      } else if (bazookaPressed) {
        this.audio.unlock();
        this.player.tryBazooka(this.computeAttackDir());
      } else if (gatlingPressed) {
        this.audio.unlock();
        this.player.tryGatling(this.computeAttackDir());
      } else if (pistolPressed) {
        this.audio.unlock();
        this.player.tryPistol(this.computeAttackDir());
      }
    }

    if (this.spawnGraceTimer > 0) {
      this.spawnGraceTimer = Math.max(0, this.spawnGraceTimer - dt);
    }

    this.player.update(
      dt,
      this.tmpMove,
      jumpPressed,
      this.activeObstacles,
      this.level.arenaRadius,
      this.level.floorY,
      this.lockedEnemy && this.lockedEnemy.alive ? this.lockedEnemy.position : null,
      this.waterActive,
    );
    if (this.multiplayerActive) {
      this.net.send({ type: 'state', x: this.player.position.x, y: this.player.position.y, z: this.player.position.z, rot: this.player.root.rotation.y, hp: this.player.hp, gear: this.player.gear } as any);
      for (const rp of this.remotePlayers.values()) rp.update(dt);
    }
    if (this.cheats.flags.godMode) this.player.hp = this.player.maxHp;
    if (this.cheats.flags.infiniteStamina) this.player.stamina = this.player.maxStamina;
    if (this.cheats.flags.infiniteHaki) this.player.haki = this.player.maxHaki;
    if (this.cheats.flags.maxLevel && this.powerLevel < 99) {
      this.powerLevel = 99;
      this.player.applyPowerLevel(this.powerLevel);
    }
    if (this.cheats.flags.allGears) this.player.setMaxUnlockedGear(5);

    // Water hazard: 3-second sinking timer with Rescue prompt.
    if (this.waterActive) {
      this.waterTimer += dt;
      this.player.position.y -= dt * 0.95;
      this.player.velocity.set(0, 0, 0);
      if (rescuePressed) {
        this.resolveWaterHazard(true);
      } else if (this.waterTimer >= this.waterMax) {
        this.resolveWaterHazard(false);
      }
    } else {
      if (this.isOverWater()) {
        this.startWaterHazard();
      } else if (this.isSafeGround()) {
        this.lastSafeGround.copy(this.player.position);
      }
    }

    // DECISION: bosses stay dormant until ALL camps are cleared AND the player enters bossArena.triggerRadius; then the gate locks. This matches the objective text.
    const campsTotalForGate = this.level.camps?.length ?? 0;
    const campsClearedForGate = countClearedCamps(this.enemies, this.level);
    if (this.rematchRush) {
      this.rushTimeRemaining = Math.max(0, this.rushTimeRemaining - dt);
      if (campsTotalForGate > 0 && campsClearedForGate >= campsTotalForGate) {
        const bonus = Math.round(ISLAND_LORE[this.currentIsland].recommendedBounty * 0.15);
        this.bounty += bonus;
        this.adventureLog.rushClears += 1;
        saveAdventureLog(this.adventureLog);
        this.saveProgress();
        this.rematchRush = false;
        this.rushTimeRemaining = 0;
        this.toastHold = Math.max(this.toastHold, 1.2);
        this.showToast(`BOUNTY RUSH CLEAR! ALL CAMPS IN TIME — +${formatBounty(bonus)}`, 1.8);
      } else if (this.rushTimeRemaining <= 0) {
        this.rematchRush = false;
        this.rushTimeRemaining = 0;
        this.toastHold = Math.max(this.toastHold, 1.0);
        this.showToast('BOUNTY RUSH FAILED — TIME UP! NO RUSH BONUS.', 1.8);
      }
    }
    const gateResult = evaluateBossGate({
      arena: this.level.bossArena,
      bossAlive: Boolean(this.activeBoss && this.activeBoss.alive),
      bossFightStarted: this.bossFightStarted,
      playerPosition: this.player.position,
      campsCleared: campsClearedForGate,
      campsTotal: campsTotalForGate,
    });
    if (gateResult === 'hint') {
      if (!this.bossGateHinted) {
        this.bossGateHinted = true;
        this.toastHold = Math.max(this.toastHold, 0.8);
        this.showToast(`CLEAR ALL CAMPS FIRST! ${campsClearedForGate} / ${campsTotalForGate}`, 1.6);
      }
    } else if (gateResult === 'outside') {
      this.bossGateHinted = false;
    } else if (gateResult === 'wake' && this.activeBoss) {
      const boss = this.activeBoss;
      this.bossFightStarted = true;
      this.bossFightTime = 0;
      this.bossHitsTaken = 0;
      boss.wake();
      this.arena?.setGateLocked(true);
      this.gateLocked = true;
      if (this.arena?.gateObstacle) {
        this.activeObstacles = [...this.level.obstacles, this.arena.gateObstacle];
      }
      this.audio.setMusicFast(true);
      this.audio.playBossPhase();
      this.cameraRig.triggerShake(0.35, 0.3);
      this.spawnFloatingText(boss.position, boss.height + 1.2, boss.displayName, '#f97316', 1.6);
      this.showToast(`${boss.displayName} — BOSS FIGHT! GATE LOCKED!`, 1.7);
      this.particles.spawnBurst(boss.position, 24, '#f97316', 9, 1.2);
    }

    // Update enemies; far enemies (>45 units) tick AI at 10 Hz and skip visuals.
    // Cove islands require enemies to stay on walkable platforms.
    const requirePlatforms = this.level.hazard === 'water';
    for (const enemy of this.enemies) {
      const nearWaterEdge =
        this.level.hazard === 'water' || this.level.theme === 'storm' || this.level.theme === 'final';
      if (enemy.kind === 'fishman_brawler' || enemy.kind === 'fishman_captain') {
        enemy.damageMult = nearWaterEdge && enemy.alive ? 1.25 : 1;
      }
      enemy.setLocked(this.lockedEnemy === enemy && enemy.alive);
      if (this.spawnGraceTimer > 0) continue;
      const dx = enemy.position.x - this.player.position.x;
      const dxz = enemy.position.z - this.player.position.z;
      if (dx * dx + dxz * dxz > 45 * 45) {
        const acc = (this.farTimers.get(enemy) ?? 0) + dt;
        if (acc >= 0.1) {
          enemy.update(acc, this.player.position, this.activeObstacles, this.level.arenaRadius, this.level.floorY, true, requirePlatforms);
          this.farTimers.set(enemy, 0);
        } else {
          this.farTimers.set(enemy, acc);
        }
      } else {
        this.farTimers.delete(enemy);
        enemy.update(dt, this.player.position, this.activeObstacles, this.level.arenaRadius, this.level.floorY, false, requirePlatforms);
      }
    }

    // Group alert: an alerted enemy wakes campmates within 8 units after 0.4 s.
    for (const e of this.enemies) {
      if (!e.alive || !e.campId) continue;
      if (e.state === 'ALERTED' && e.sm.stateTimer >= 0.4) {
        if (!this.alertedBroadcast.get(e)) {
          this.alertedBroadcast.set(e, true);
          for (const other of this.enemies) {
            if (
              other !== e &&
              other.alive &&
              other.campId === e.campId &&
              !other.dormant &&
              other.position.distanceTo(e.position) <= 8
            ) {
              other.alert(this.player.position);
            }
          }
          this.callMarineReinforcements(e);
        }
      } else if (e.state !== 'ALERTED') {
        this.alertedBroadcast.set(e, false);
      }
    }

    // Remove enemies whose defeat animation has finished (and dispose their meshes).
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.deathFinished) {
        if (this.lockedEnemy === e) this.lockedEnemy = null;
        removeAndDispose(e.root);
        this.enemies.splice(i, 1);
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (!p.update(dt, this.level.floorY)) {
        p.dispose(this.scene);
        this.projectiles.splice(i, 1);
      }
    }

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const m = this.pickups[i];
      const alive = m.update(dt);
      if (alive && this.screen === 'PLAYING' && !this.waterActive) {
        const dist = Math.hypot(
          m.position.x - this.player.position.x,
          m.position.z - this.player.position.z,
        );
        if (dist <= m.radius + this.player.radius + 0.35) {
          this.player.heal(m.healAmount);
          this.player.startEating(m.kind === 'big' ? 0.9 : 0.55);
          this.audio.playMeatPickup();
          this.particles.spawnBurst(m.position, 10, m.kind === 'big' ? '#fb923c' : '#fde047', 4.5, 0.8);
          this.showToast(
            m.kind === 'big' ? `+${m.healAmount} HP BIG MEAT!` : `+${m.healAmount} HP MEAT BONE!`,
            0.9,
          );
          m.alive = false;
        }
      }
      if (!m.alive) {
        m.dispose(this.scene);
        this.pickups.splice(i, 1);
      }
    }

    if (this.screen === 'PLAYING') {
      this.combat.resolve(
        this.player,
        this.enemies,
        this.projectiles,
        this.difficulty === 'hard' ? 1.35 : 1.0,
      );
    }
    this.particles.update(dt);

    this.cameraRig.update(
      dt,
      this.player.position,
      this.lockedEnemy && this.lockedEnemy.alive ? this.lockedEnemy.position : null,
      this.level.arenaRadius,
      this.level.floorY,
      this.activeObstacles,
    );
    this.arena?.updateShadow(this.player.position);

    this.input.endFixedStep();
  };

  private projectToScreen(world: THREE.Vector3, out: { x: number; y: number; onScreen: boolean }): void {
    this.tmpProj.copy(world).project(this.cameraRig.camera);
    out.x = (this.tmpProj.x * 0.5 + 0.5) * window.innerWidth;
    out.y = (-this.tmpProj.y * 0.5 + 0.5) * window.innerHeight;
    out.onScreen = this.tmpProj.z > -1 && this.tmpProj.z < 1;
  }

  private render = (_alpha: number, _frameDt: number, rawFrameDt: number): void => {
    // FPS uses the real frame time, because the clamped frameDt cannot go below 20 FPS.
    // A time-based smoothing (~0.35 s) settles quickly to the true rate.
    const fpsDt = Math.min(Math.max(rawFrameDt, 0.001), 1);
    this.fpsSmooth += (1 / fpsDt - this.fpsSmooth) * (1 - Math.exp(-fpsDt / 0.35));
    this.trackAutoQuality();

    if (this.screen === 'VOYAGE' && this.voyage.scene3d && this.voyage.camera) {
      this.renderer.render(this.voyage.scene3d, this.voyage.camera);
      return;
    }

    this.renderer.render(this.scene, this.cameraRig.camera);

    const target =
      (this.lockedEnemy && this.lockedEnemy.alive ? this.lockedEnemy : null) ??
      findNearestAliveEnemy(this.enemies, this.player.position) ??
      this.enemies[0];

    let sx = 0;
    let sy = 0;
    let onScreen = false;

    if (this.lockedEnemy && this.lockedEnemy.alive) {
      this.tmpProj.copy(this.lockedEnemy.position);
      this.tmpProj.y += 1.45;
      this.tmpProj.project(this.cameraRig.camera);
      onScreen = this.tmpProj.z > -1 && this.tmpProj.z < 1;
      sx = (this.tmpProj.x * 0.5 + 0.5) * window.innerWidth;
      sy = (-this.tmpProj.y * 0.5 + 0.5) * window.innerHeight;
    }

    // Project overhead HP bars
    this.overheadBarPool.length = 0;
    const overheadBars = this.overheadBarPool;
    if (this.screen === 'PLAYING') {
      const p = { x: 0, y: 0, onScreen: false };
      for (const e of this.enemies) {
        if (!e.alive || e.dormant) continue;
        this.tmpProj.copy(e.position);
        this.tmpProj.y += e.height + 0.55;
        this.tmpProj.project(this.cameraRig.camera);
        p.x = (this.tmpProj.x * 0.5 + 0.5) * window.innerWidth;
        p.y = (-this.tmpProj.y * 0.5 + 0.5) * window.innerHeight;
        if (this.tmpProj.z <= -1 || this.tmpProj.z >= 1) continue;
        const item = this.overheadBarItemPool.pop() ?? {
          id: e.id,
          x: p.x,
          y: p.y,
          ratio: e.hp / e.maxHp,
          isBoss: isBossKind(e.kind),
        };
        item.id = e.id;
        item.x = p.x;
        item.y = p.y;
        item.ratio = e.hp / e.maxHp;
        item.isBoss = isBossKind(e.kind);
        overheadBars.push(item);
      }
    }

    // Project floating damage/XP texts with a little bounce
    this.floatingTextPool.length = 0;
    const floatingTexts = this.floatingTextPool;
    if (this.screen === 'PLAYING') {
      const p = { x: 0, y: 0, onScreen: false };
      this.floatingTexts.forEach((f, index) => {
        this.projectToScreen(f.world, p);
        if (!p.onScreen) return;
        const t = f.age / f.life;
        const item = this.floatingTextItemPool.pop() ?? {
          id: index,
          text: f.text,
          color: f.color,
          x: p.x,
          y: p.y,
          opacity: Math.max(0, 1 - t * t),
          scale: 1.25 - t * 0.3 + Math.sin(f.age * 20) * 0.07 * (1 - t),
        };
        item.id = index;
        item.text = f.text;
        item.color = f.color;
        item.x = p.x;
        item.y = p.y;
        item.opacity = Math.max(0, 1 - t * t);
        item.scale = 1.25 - t * 0.3 + Math.sin(f.age * 20) * 0.07 * (1 - t);
        floatingTexts.push(item);
      });
    }

    const bossNeedsGear5 =
      this.activeBoss?.kind === 'tidal_emperor' &&
      (this.activeBoss as TidalEmperor).gear5ShieldUp;

    this.touch.setGearState(
      this.player.gear,
      getMaxUnlockedGear(this.powerLevel, this.bossGear5Awakened),
    );
    this.touch.setArmamentState(this.player.armamentActive);
    this.touch.setStanceState(this.player.gear === 4);
    this.touch.setMuteState(this.audioSettings.muted);

    const campsTotal = this.level.camps?.length ?? 0;
    const campsCleared = countClearedCamps(this.enemies, this.level);

    let objectiveText: string;
    if (campsCleared < campsTotal) {
      objectiveText = `Camps cleared ${campsCleared} / ${campsTotal} • Clear all camps, then defeat ${this.getActiveBossName()}`;
    } else if (this.activeBoss && this.activeBoss.alive) {
      objectiveText = this.bossFightStarted
        ? `Camps cleared ${campsCleared} / ${campsTotal} • Defeat ${this.getActiveBossName()}`
        : `Camps cleared ${campsCleared} / ${campsTotal} • Enter the boss arena`;
    } else {
      objectiveText = `Camps cleared ${campsCleared} / ${campsTotal} • Island clear!`;
    }

    // DECISION: in-world objective arrow points toward the nearest uncleared camp, or to the boss once all camps are cleared.
    const objective = computeObjective({
      enemies: this.enemies,
      level: this.level,
      playerPosition: this.player.position,
      boss: this.activeBoss,
      bossFightStarted: this.bossFightStarted,
    });
    const minimap = this.buildMinimap(objective);
    let edgeArrowAngle: number | null = null;
    if (objective) {
      const dx = objective.x - this.player.position.x;
      const dz = objective.z - this.player.position.z;
      if (Math.hypot(dx, dz) > 2.5) {
        this.cameraRig.getForwardXZ(this.tmpVecA);
        const fx = this.tmpVecA.x;
        const fz = this.tmpVecA.z;
        edgeArrowAngle = (Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz) * 180) / Math.PI;
      }
    }

    this.hud.update(
      buildHudSnapshot({
        screen: this.screen,
        panel: this.panel,
        storyCard: this.storyCard,
        rematch: this.panel === 'wanted' ? this.buildWantedRematch() : null,
        adventureLog: this.adventureLog,
        audioSettings: this.audioSettings,
        difficulty: this.difficulty,
        island: this.currentIsland,
        clearedIslands: this.clearedIslands,
        player: this.player,
        comboCount: this.comboCount,
        comboRank: this.getComboRank(),
        koCount: this.koCount,
        level: this.powerLevel,
        xpTotal: this.xpTotal,
        xpIntoLevel: this.xpIntoLevel,
        xpNeed: this.xpNeed,
        unlockedGear: getMaxUnlockedGear(this.powerLevel, this.bossGear5Awakened),
        bounty: this.bounty,
        campsCleared,
        campsTotal,
        objectiveText,
        rushTimeRemaining: this.rushTimeRemaining,
        edgeArrowAngle,
        minimap,
        enemiesAlive: countAliveEnemies(this.enemies),
        enemiesTotal: this.enemies.length,
        locked: Boolean(this.lockedEnemy && this.lockedEnemy.alive),
        target: target ?? null,
        activeBoss: this.activeBoss,
        bossActive: Boolean(this.bossFightStarted && this.activeBoss && this.activeBoss.alive),
        bossNeedsGear5,
        enemyScreenX: sx,
        enemyScreenY: sy,
        enemyOnScreen: onScreen,
        overheadBars,
        floatingTexts,
        pointerLocked: this.input.pointerLocked,
        muted: this.audio.isMuted,
        message: this.toastMessage,
        bestScore: this.bestScore,
        reduceMotion: this.reduceMotion,
        qualitySetting: this.qualitySetting,
        qualityEffective: this.qualityEffective,
        waterActive: this.waterActive,
        waterTimer: this.waterTimer,
        waterMax: this.waterMax,
      }),
    );

    // Return pooled HUD item objects to their pools for reuse next frame.
    for (const item of this.overheadBarPool) this.overheadBarItemPool.push(item);
    this.overheadBarPool.length = 0;
    for (const item of this.floatingTextPool) this.floatingTextItemPool.push(item);
    this.floatingTextPool.length = 0;
    this.minimapCampsPool.length = 0;

    if (this.debugOverlay.enabled) {
      const lockoutParts: string[] = [];
      if (this.player.seastoneLockTimer > 0) lockoutParts.push(`seastone ${this.player.seastoneLockTimer.toFixed(1)}s`);
      if (this.player.tarnishedTimer > 0) lockoutParts.push(`tarnished ${this.player.tarnishedTimer.toFixed(1)}s`);
      if (this.player.gear3WeakTimer > 0) lockoutParts.push(`shrunken ${this.player.gear3WeakTimer.toFixed(1)}s`);
      if (this.player.gear5ExhaustTimer > 0) lockoutParts.push(`hungry ${this.player.gear5ExhaustTimer.toFixed(1)}s`);
      if (this.player.armamentActive) lockoutParts.push('armament ON');
      this.debugOverlay.update({
        fps: this.fpsSmooth,
        island: this.currentIsland,
        level: this.powerLevel,
        xpTotal: this.xpTotal,
        xpIntoLevel: this.xpIntoLevel,
        xpNeed: this.xpNeed,
        gear: this.player.gear,
        lockout: lockoutParts.length ? lockoutParts.join(', ') : 'none',
        enemies: this.enemies
          .filter((e) => e.alive)
          .map((e) => ({
            id: e.id,
            kind: e.kind,
            state: e.state,
            distHome: e.position.distanceTo(e.homePosition),
            hp: e.hp,
            maxHp: e.maxHp,
          })),
      });
    }
  };
}
