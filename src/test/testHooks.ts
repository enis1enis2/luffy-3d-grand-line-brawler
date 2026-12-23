import * as THREE from 'three';
import type { Game } from '../Game';
import { xpForLevel, MAX_LEVEL, bountyForXp, STARTING_BOUNTY } from '../systems/Progression';
import { resolveEntityObstacles } from '../systems/Collision';
import {
  computeObjective,
  countClearedCamps,
  getMaxUnlockedGear,
  isCampCleared,
} from '../systems/EncounterRules';
import { getArenaShadowQuality, isLandAt } from '../levels/ArenaBuilder';

/**
 * Dev-only test API exposed as window.__luffyTest when the URL has ?debug=1.
 * main.ts loads this module only in dev mode, so production builds do not include it.
 */
export function installTestHooks(game: Game): void {
  // TypeScript private fields are compile-time only; the test layer reads game state directly.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const g = game as any;
  const originalRandom = Math.random;

  const findEnemy = (id: string) => {
    const exact = g.enemies.find((e: any) => e.id === id);
    if (exact) return exact;
    return g.enemies.find((e: any) => e.id.startsWith(id));
  };

  const enemySummary = (e: any) => ({
    id: e.id,
    kind: e.kind,
    state: e.state,
    hp: e.hp,
    maxHp: e.maxHp,
    alive: e.alive,
    dormant: e.dormant,
    isBoss: e.isBoss,
    campId: e.campId ?? null,
    position: { x: e.position.x, y: e.position.y, z: e.position.z },
    homeDistance: e.position.distanceTo(e.homePosition),
    attackElement: e.attackElement,
    willpower: Number.isFinite(e.willpower) ? e.willpower : 'Infinity',
    stretchTimer: e.stretchTimer ?? 0,
  });

  const api = {
    getState() {
      const p = g.player;
      const boss = g.activeBoss;
      const v = g.voyage;
      const campsTotal = g.level.camps?.length ?? 0;
      return {
        screen: g.screen,
        island: g.currentIsland,
        difficulty: g.difficulty,
        reduceMotion: g.reduceMotion,
        quality: { setting: g.qualitySetting, effective: g.qualityEffective },
        time: performance.now(),
        simTime: g.simTime,
        fps: g.fpsSmooth,
        camera: {
          x: g.cameraRig.camera.position.x,
          y: g.cameraRig.camera.position.y,
          z: g.cameraRig.camera.position.z,
        },
        minimapSize: g.level.size ?? 100,
        playerRadius: p.radius,
        player: {
          hp: p.hp,
          maxHp: p.maxHp,
          stamina: p.stamina,
          maxStamina: p.maxStamina,
          haki: p.haki,
          maxHaki: p.maxHaki,
          gear: p.gear,
          gear4Stance: p.gear4Stance,
          level: g.powerLevel,
          xpTotal: g.xpTotal,
          xpIntoLevel: g.xpIntoLevel,
          xpNeed: g.xpNeed,
          bounty: g.bounty,
          position: { x: p.position.x, y: p.position.y, z: p.position.z },
          grounded: p.grounded,
          gear3Timer: p.gear3Timer,
          gear3WeakTimer: p.gear3WeakTimer,
          gear4Timer: p.gear4Timer,
          gear5Timer: p.gear5Timer,
          gear5ExhaustTimer: p.gear5ExhaustTimer,
          tarnishedTimer: p.tarnishedTimer,
          seastoneLockTimer: p.seastoneLockTimer,
          gearSwitchTimer: p.gearSwitchTimer,
          armamentActive: p.armamentActive,
          bounceCooldown: p.bounceCooldown,
          bounceCount: p.bounceCount,
          gear5BounceCount: p.gear5BounceCount,
          activeAttack: p.activeAttack,
          attackPhase: p.attackPhase,
          attackCooldown: p.attackCooldown,
          attackId: p.attackId,
          invulnTimer: p.invulnTimer,
          pistolCooldown: p.pistolCooldown,
          gatlingCooldown: p.gatlingCooldown,
          bazookaCooldown: p.bazookaCooldown,
          maxUnlockedGear: p.maxUnlockedGear,
        },
        enemies: g.enemies.map(enemySummary),
        campsCleared: countClearedCamps(g.enemies, g.level),
        campsTotal,
        bossFightStarted: g.bossFightStarted,
        gateLocked: g.gateLocked,
        objective: computeObjective({
          enemies: g.enemies,
          level: g.level,
          playerPosition: g.player.position,
          boss: g.activeBoss,
          bossFightStarted: g.bossFightStarted,
        }),
        toast: g.toastMessage,
        floats: g.floatingTexts.map((f: any) => f.text),
        koCount: g.koCount,
        comboCount: g.comboCount,
        bossGear5Awakened: g.bossGear5Awakened,
        boss: boss
          ? {
              ...enemySummary(boss),
              phase: boss.phase ?? 1,
              gear5ShieldUp: Boolean(boss.gear5ShieldUp),
              vulnerable: Boolean(boss.vulnerable),
            }
          : null,
        bossGateHinted: g.bossGateHinted,
        waterActive: g.waterActive,
        waterTimer: g.waterTimer,
        voyage: {
          active: v.active,
          finished: v.finished,
          phase: v.phases?.[v.phaseIndex]?.name ?? null,
          phaseIndex: v.phaseIndex ?? null,
          mode: g.voyageMode,
          targetIsland: g.voyageTargetIsland,
          overlayPhase: document.querySelector('.voyage-overlay')?.getAttribute('data-phase') ?? null,
        },
        memory: {
          geometries: g.renderer.info.memory.geometries,
          textures: g.renderer.info.memory.textures,
        },
        render: {
          calls: g.renderer.info.render.calls,
          triangles: g.renderer.info.render.triangles,
        },
        clearedIslands: [...g.clearedIslands],
        bestScore: g.bestScore,
        touchVisible: g.touch.visible,
        edgeArrowVisible: document.querySelector('[data-edge-arrow]')?.classList.contains('visible') ?? false,
        armTag: document.querySelector('[data-arm]')?.textContent ?? null,
        objectiveText: document.querySelector('[data-objective]')?.textContent ?? null,
        campsLabel: document.querySelector('[data-stage-label]')?.textContent ?? null,
        gearTag: document.querySelector('[data-gear]')?.textContent ?? null,
        toastVisible: document.querySelector('[data-toast]')?.classList.contains('visible') ?? false,
      };
    },

    teleportPlayer(x: number, z: number, y?: number) {
      const p = g.player;
      const groundY = resolveEntityObstacles(
        new THREE.Vector3(x, y ?? g.level.floorY + 2, z),
        p.radius,
        g.activeObstacles,
        g.level.floorY,
      );
      const finalY = y ?? (g.level.hazard === 'water' ? Math.max(g.level.floorY, groundY) : g.level.floorY);
      const safeY = y ?? (g.level.hazard === 'water' ? (groundY > g.level.floorY + 0.5 ? groundY : g.level.floorY + 0.05) : g.level.floorY);
      p.position.set(x, Number.isFinite(safeY) ? safeY : finalY, z);
      p.velocity.set(0, 0, 0);
      p.root.position.copy(p.position);
      if (g.level.hazard !== 'water' || safeY > g.level.floorY + 0.5) {
        g.lastSafeGround.copy(p.position);
      }
      return { x: p.position.x, y: p.position.y, z: p.position.z };
    },

    setLevel(n: number) {
      const target = Math.max(1, Math.min(MAX_LEVEL, Math.floor(n)));
      if (target <= 1) {
        g.powerLevel = 1;
        g.xpIntoLevel = 0;
        g.xpNeed = xpForLevel(1);
        g.xpTotal = 0;
        g.bounty = STARTING_BOUNTY;
        g.player.applyPowerLevel(1, false);
        g.player.setMaxUnlockedGear(1);
        return { level: 1, toast: g.toastMessage };
      }
      let cumulative = 0;
      for (let l = 1; l < target; l++) cumulative += xpForLevel(l);
      g.xpTotal = cumulative;
      g.powerLevel = target - 1;
      g.xpIntoLevel = xpForLevel(target - 1);
      g.xpNeed = xpForLevel(target - 1);
      g.bounty = bountyForXp(g.xpTotal);
      g.tryLevelUpFromXp();
      return {
        level: g.powerLevel,
        unlockedGear: getMaxUnlockedGear(g.powerLevel, g.bossGear5Awakened),
        toast: g.toastMessage,
      };
    },

    setHp(n: number) {
      g.player.hp = Math.max(0, Math.min(g.player.maxHp, n));
      if (g.player.hp <= 0 && g.screen === 'PLAYING') {
        g.enterDefeat();
      }
      return g.player.hp;
    },

    damageEnemy(id: string, n: number, breaksShield = true, knockback = 0, allowSneak = false) {
      const enemy = findEnemy(id);
      if (!enemy || !enemy.alive) return { ok: false, reason: 'enemy not found or dead' };
      const dir = new THREE.Vector3(
        enemy.position.x - g.player.position.x,
        0,
        enemy.position.z - g.player.position.z,
      );
      if (dir.lengthSq() < 0.0001) dir.set(0, 0, -1);
      dir.normalize();
      const res = enemy.receiveHit(n, dir, knockback, g.player.position, breaksShield);
      if (res.killed) {
        g.registerKo(enemy, { sneak: Boolean(res.sneak) && allowSneak, attackKind: 'pistol' });
      }
      return { ok: true, ...res, hp: enemy.hp, state: enemy.state, alive: enemy.alive };
    },

    killAllInCamp(campId: string) {
      const targets = g.enemies.filter((e: any) => e.campId === campId && e.alive);
      for (const e of targets) {
        api.damageEnemy(e.id, 1_000_000);
      }
      return {
        killed: targets.length,
        campsCleared: countClearedCamps(g.enemies, g.level),
        campCleared: isCampCleared(g.enemies, campId),
      };
    },

    killBoss() {
      const boss = g.activeBoss ?? g.enemies.find((e: any) => e.isBoss && e.alive);
      if (!boss || !boss.alive) return { ok: false, reason: 'no living boss' };
      // Dormant bosses are immune to hits in gameplay; wake first for direct test kills.
      if (boss.dormant) boss.wake();
      if ('gear5ShieldUp' in boss) boss.gear5ShieldUp = false;
      const dir = new THREE.Vector3(0, 0, -1);
      const res = boss.receiveHit(boss.hp + 100000, dir, 0, g.player.position, true);
      if (res.killed) {
        g.registerKo(boss, { sneak: false, attackKind: 'bazooka' });
      }
      return { ok: true, killed: res.killed, screen: g.screen, voyage: g.voyageMode };
    },

    setGear(n: number) {
      const p = g.player;
      p.setMaxUnlockedGear(5);
      p.stamina = p.maxStamina;
      if (p.gear === n) return { ok: true, gear: p.gear };
      const ok = p.setGear(n as 1 | 2 | 3 | 4 | 5);
      return { ok, gear: p.gear, stance: p.gear4Stance };
    },

    triggerSeastone() {
      g.player.applySeastoneHit(4.0);
      return { seastoneLockTimer: g.player.seastoneLockTimer, gear: g.player.gear };
    },

    advanceVoyage() {
      const v = g.voyage;
      if (!v.active || !v.phases?.length) return { ok: false };
      const current = v.phases[v.phaseIndex];
      if (!current) return { ok: false };
      v.phaseElapsed = current.duration;
      return { ok: true, advancingFrom: current.name };
    },

    setSeed(n: number | null) {
      if (n === null) {
        Math.random = originalRandom;
        return { ok: true, restored: true };
      }
      let a = n >>> 0;
      Math.random = () => {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      return { ok: true, seed: n };
    },

    // Helpers used by the scripted play test.
    clearInput() {
      g.touchQueue = { pistol: false, gatling: false, bazooka: false, jump: false, dash: false, haki: false, armament: false, rocket: false, lock: false, balloon: false, stance: false, gear: 0 };
      return true;
    },

    getCampCenter(campId: string) {
      const camp = g.level.camps?.find((c: any) => c.id === campId);
      return camp ? { x: camp.center.x, z: camp.center.z, radius: camp.radius } : null;
    },

    /** Farthest walkable land point from (x, z), used by the leash test. */
    findFarLandPoint(x: number, z: number) {
      let best = { x: 0, z: 42 };
      let bestDist = -1;
      const lim = g.level.arenaRadius - 2;
      for (let px = -lim; px <= lim; px += 2) {
        for (let pz = -lim; pz <= lim; pz += 2) {
          if (!isLandAt(px, pz, g.level)) continue;
          const d = Math.hypot(px - x, pz - z);
          if (d > bestDist) {
            bestDist = d;
            best = { x: px, z: pz };
          }
        }
      }
      return { ...best, distance: +bestDist.toFixed(2) };
    },

    getIslandInfo() {
      return {
        island: g.currentIsland,
        floorY: g.level.floorY,
        arenaRadius: g.level.arenaRadius,
        hazard: g.level.hazard ?? 'none',
        camps: (g.level.camps ?? []).map((c: any) => ({ id: c.id, x: c.center.x, z: c.center.z })),
        bossArena: g.level.bossArena ?? null,
        spawn: g.level.playerSpawn,
      };
    },

    startIsland(island: number) {
      g.loadIsland(island);
      return { screen: g.screen, island: g.currentIsland };
    },

    setDifficulty(mode: 'normal' | 'hard') {
      g.difficulty = mode;
      return g.difficulty;
    },

    setReduceMotion(enabled: boolean) {
      g.setReduceMotion(enabled);
      return g.reduceMotion;
    },

    getRendererMemory() {
      return {
        geometries: g.renderer.info.memory.geometries,
        textures: g.renderer.info.memory.textures,
        programs: g.renderer.info.programs?.length ?? 0,
      };
    },

    forceLandingBounceTest() {
      // Test helper: put the player in Gear 5 in the air so the landing bounce runs.
      const p = g.player;
      p.position.y = g.level.floorY + 4;
      p.velocity.set(0, -14, 0);
      p.grounded = false;
      return true;
    },

    getDisposeDiagnostics() {
      return {
        disposed: g.disposed === true,
        canvasConnected: Boolean(g.renderer?.domElement?.isConnected),
        hasCanvas: Boolean(document.querySelector('canvas[data-engine]')),
        hasHud: Boolean(document.querySelector('.hud')),
        hasTouch: Boolean(document.querySelector('.touch-controls')),
        hasVoyageOverlay: Boolean(document.querySelector('.voyage-overlay')),
        touchActiveClass: g.container.classList.contains('touch-active'),
        loopRunning: g.loop.running === true,
        musicTimerActive: g.audio.musicTimer !== null,
        audioCtxOpen: g.audio.ctx !== null,
        finalReturnTimerPending: g.finalReturnTimer !== null,
        touchAbortAborted: g.touch.abort.signal.aborted,
        sceneChildren: g.scene.children.length,
        enemiesRemaining: g.enemies.length,
        projectilesRemaining: g.projectiles.length,
        pickupsRemaining: g.pickups.length,
        floatsRemaining: g.floatingTexts.length,
      };
    },

    /** Call Game.dispose() twice and report which listener handles it removed. */
    disposeGame() {
      const removedWindowListeners: string[] = [];
      const removedDocumentListeners: string[] = [];
      const removedCanvasListeners: string[] = [];
      const win = window as unknown as { removeEventListener: (...args: any[]) => void };
      const doc = document as unknown as { removeEventListener: (...args: any[]) => void };
      const canvas = g.renderer.domElement as unknown as {
        removeEventListener: (...args: any[]) => void;
      };
      const origWin = win.removeEventListener;
      const origDoc = doc.removeEventListener;
      const origCanvas = canvas.removeEventListener;
      const track =
        (orig: (...args: any[]) => void, target: unknown, list: string[]) =>
        (type: string, ...args: any[]) => {
          list.push(type);
          orig.call(target, type, ...args);
        };
      win.removeEventListener = track(origWin, window, removedWindowListeners);
      doc.removeEventListener = track(origDoc, document, removedDocumentListeners);
      canvas.removeEventListener = track(origCanvas, canvas, removedCanvasListeners);
      try {
        g.dispose();
        g.dispose();
      } finally {
        win.removeEventListener = origWin;
        doc.removeEventListener = origDoc;
        canvas.removeEventListener = origCanvas;
      }
      return {
        removedWindowListeners,
        removedDocumentListeners,
        removedCanvasListeners,
        diagnostics: api.getDisposeDiagnostics(),
      };
    },

    getQualityState() {
      const shadow = getArenaShadowQuality();
      return {
        setting: g.qualitySetting,
        effective: g.qualityEffective,
        pixelRatio: g.renderer.getPixelRatio(),
        canvasWidth: g.renderer.domElement.width,
        canvasHeight: g.renderer.domElement.height,
        cssWidth: window.innerWidth,
        cssHeight: window.innerHeight,
        rendererShadowMap: g.renderer.shadowMap.enabled,
        shadowEnabled: shadow.enabled,
        shadowMapSize: shadow.enabled ? shadow.mapSize : 0,
        particleScale: g.particles.getQualityScale(),
        particlesActive: g.particles.getActiveCount(),
      };
    },

    setQuality(setting: 'auto' | 'high' | 'medium' | 'low') {
      g.setQualitySetting(setting);
      return api.getQualityState();
    },

    clearParticles() {
      g.particles.clearActive();
      return g.particles.getActiveCount();
    },

    spawnTestBurst(count = 40) {
      const p = g.player.position;
      g.particles.spawnBurst(new THREE.Vector3(p.x, p.y + 1, p.z), count, '#fde047', 1, 1, 0);
      return g.particles.getActiveCount();
    },

    getGpuInfo() {
      const gl = g.renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const attrs = gl.getContextAttributes?.();
      return {
        vendor: String(ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR)),
        renderer: String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)),
        version: String(gl.getParameter(gl.VERSION)),
        antialias: Boolean(attrs?.antialias),
      };
    },
  };

  (window as unknown as { __luffyTest: typeof api }).__luffyTest = api;
}
