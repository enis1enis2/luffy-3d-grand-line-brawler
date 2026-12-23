import type * as THREE from 'three';
import type { IslandId, IslandTheme } from '../core/types';
import { ISLAND_LORE } from '../systems/IslandLore';
import { formatBounty } from '../systems/Progression';
import type { QualityLevel } from '../systems/Quality';
import { VoyageScene, type VoyageDock, type VoyageVisualPhase } from './VoyageScene';

export type VoyageMode = 'next' | 'final' | 'coldopen';

export interface VoyageVictoryData {
  island: IslandId;
  title: string;
  koCount: number;
  bestKo: number;
  xpGain: number;
  bounty: number;
  bountyGain: number;
}

export interface VoyageOptions {
  mode: VoyageMode;
  toIsland: IslandId;
  toIslandName: string;
  theme: IslandTheme;
  dock: VoyageDock;
  victory: VoyageVictoryData | null;
  reduceMotion: boolean;
  quality: QualityLevel;
}

interface PhaseDef {
  name: 'victory' | 'teleport' | 'sailing' | 'arrival' | 'departure';
  duration: number;
}

// DECISION: timings — next: victory 1.5 s + teleport 2 s + sailing 12 s + arrival 4 s; final: victory 1.5 s + teleport 2 s + departure 10 s; cold open: teleport 1.2 s + sailing 5.5 s + arrival 4 s. Reduce Motion uses one short fade.
function buildPhases(mode: VoyageMode, reduceMotion: boolean): PhaseDef[] {
  if (reduceMotion) {
    if (mode === 'coldopen') return [{ name: 'teleport', duration: 0.8 }];
    if (mode === 'final') {
      return [
        { name: 'victory', duration: 1.2 },
        { name: 'teleport', duration: 1.6 },
      ];
    }
    return [
      { name: 'victory', duration: 1.2 },
      { name: 'teleport', duration: 0.6 },
    ];
  }
  if (mode === 'coldopen') {
    return [
      { name: 'teleport', duration: 1.2 },
      { name: 'sailing', duration: 5.5 },
      { name: 'arrival', duration: 4.0 },
    ];
  }
  if (mode === 'final') {
    return [
      { name: 'victory', duration: 1.5 },
      { name: 'teleport', duration: 2.0 },
      { name: 'departure', duration: 10.0 },
    ];
  }
  return [
    { name: 'victory', duration: 1.5 },
    { name: 'teleport', duration: 2.0 },
    { name: 'sailing', duration: 12.0 },
    { name: 'arrival', duration: 4.0 },
  ];
}

export class VoyageDirector {
  private readonly container: HTMLElement;
  private overlay: HTMLElement | null = null;
  private scene: VoyageScene | null = null;
  private options: VoyageOptions | null = null;
  private phases: PhaseDef[] = [];
  private phaseIndex = 0;
  private phaseElapsed = 0;
  private totalElapsed = 0;
  private skipHold = 0;
  private time = 0;
  private visualPhase: VoyageVisualPhase = 'teleport';
  private _active = false;
  private _finished = false;
  // Cached DOM nodes so the voyage update does not query the DOM every tick.
  private fadeEl: HTMLElement | null = null;
  private swirlEl: HTMLElement | null = null;
  private fistEl: HTMLElement | null = null;
  private hatEl: HTMLElement | null = null;
  private needleEl: HTMLElement | null = null;
  private titleEl: HTMLElement | null = null;
  private skipEl: HTMLElement | null = null;
  private skipFillEl: HTMLElement | null = null;
  private victoryTitleEl: HTMLElement | null = null;
  private victoryNewsEl: HTMLElement | null = null;
  private victoryStatsEl: HTMLElement | null = null;
  private victoryBountyEl: HTMLElement | null = null;
  private victoryGainEl: HTMLElement | null = null;
  private islandNameEl: HTMLElement | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
  }

  public get active(): boolean {
    return this._active;
  }

  public get finished(): boolean {
    return this._finished;
  }

  public get scene3d(): THREE.Scene | null {
    return this.scene?.scene ?? null;
  }

  public get camera(): THREE.PerspectiveCamera | null {
    return this.scene?.camera ?? null;
  }

  public start(options: VoyageOptions): void {
    this.stopSceneOnly();
    this.options = options;
    this.phases = buildPhases(options.mode, options.reduceMotion);
    this.phaseIndex = 0;
    this.phaseElapsed = 0;
    this.totalElapsed = 0;
    this.skipHold = 0;
    this.time = 0;
    this._finished = false;
    this._active = true;
    this.scene = new VoyageScene(options.theme, options.dock, options.quality);
    this.scene.setAspect(window.innerWidth / window.innerHeight);
    this.ensureOverlay();
    this.populateVictoryCard();
    this.overlay!.classList.add('active');
    this.syncPhaseDom();
  }

  public setAspect(aspect: number): void {
    this.scene?.setAspect(aspect);
  }

  public update(dt: number, skipHeld: boolean): void {
    if (!this._active || !this.options) return;
    this.time += dt;
    this.totalElapsed += dt;
    this.phaseElapsed += dt;

    const phase = this.phases[this.phaseIndex];
    if (!phase) {
      this.finish();
      return;
    }

    // DECISION: skip is hold SPACE/ENTER for 1 s, only after the first 3 s, and disabled under Reduce Motion (which is already a fade).
    // Hold SPACE for 1 s after the first 3 s to skip the voyage.
    if (!this.options.reduceMotion && this.totalElapsed >= 3 && skipHeld) {
      this.skipHold += dt;
      if (this.skipHold >= 1.0) {
        this.finish();
        return;
      }
    } else {
      this.skipHold = 0;
    }

    if (this.phaseElapsed >= phase.duration) {
      this.phaseIndex += 1;
      this.phaseElapsed = 0;
      if (this.phaseIndex >= this.phases.length) {
        this.finish();
        return;
      }
      this.syncPhaseDom();
    }

    const current = this.phases[this.phaseIndex];
    const progress = Math.min(1, this.phaseElapsed / current.duration);
    this.visualPhase = this.mapVisualPhase(current.name);
    this.scene?.update(dt, this.visualPhase, progress, this.options.reduceMotion);
    this.updateDom(progress);
  }

  private mapVisualPhase(name: PhaseDef['name']): VoyageVisualPhase {
    if (name === 'victory' || name === 'teleport') return 'teleport';
    return name;
  }

  private ensureOverlay(): void {
    if (this.overlay) return;
    const el = document.createElement('div');
    el.className = 'voyage-overlay';
    el.innerHTML = `
      <div class="voyage-fade" data-voyage-fade></div>
      <div class="voyage-victory" data-voyage-victory>
        <div class="victory-inner">
          <div class="story-badge news-coo">NEWS COO EXTRA</div>
          <div class="victory-clear" data-victory-title>ISLAND CLEAR!</div>
          <div class="victory-news" data-victory-news></div>
          <div class="victory-stats" data-victory-stats></div>
          <div class="wanted-poster">
            <div class="wanted-head">WANTED</div>
            <div class="wanted-name">STRAW HAT LUFFY</div>
            <div class="wanted-bust">☠</div>
            <div class="wanted-label">DEAD OR ALIVE</div>
            <div class="wanted-bounty" data-victory-bounty></div>
            <div class="wanted-gain" data-victory-gain></div>
          </div>
        </div>
      </div>
      <div class="voyage-teleport" data-voyage-teleport>
        <div class="teleport-swirl" data-teleport-swirl></div>
        <div class="teleport-fist" data-teleport-fist></div>
        <div class="teleport-hat" data-teleport-hat></div>
      </div>
      <div class="voyage-title-card" data-voyage-title>
        <div class="voyage-next-label">NEXT DESTINATION</div>
        <div class="voyage-island-name" data-voyage-island></div>
        <div class="log-pose">
          <div class="log-pose-ring"></div>
          <div class="log-pose-needle" data-log-needle></div>
          <div class="log-pose-label">LOG POSE</div>
        </div>
      </div>
      <div class="voyage-ending" data-voyage-ending>
        <div class="ending-title">KING OF THE SEAS!</div>
        <div class="ending-sub">The Tidal Emperor has fallen. The grand voyage is complete.</div>
      </div>
      <div class="voyage-skip" data-voyage-skip>
        <span>Hold <kbd>SPACE</kbd> to skip</span>
        <div class="skip-bar"><div data-skip-fill></div></div>
      </div>
    `;
    this.container.appendChild(el);
    this.overlay = el;
    this.fadeEl = el.querySelector('[data-voyage-fade]');
    this.swirlEl = el.querySelector('[data-teleport-swirl]');
    this.fistEl = el.querySelector('[data-teleport-fist]');
    this.hatEl = el.querySelector('[data-teleport-hat]');
    this.needleEl = el.querySelector('[data-log-needle]');
    this.titleEl = el.querySelector('[data-voyage-title]');
    this.skipEl = el.querySelector('[data-voyage-skip]');
    this.skipFillEl = el.querySelector('[data-skip-fill]');
    this.victoryTitleEl = el.querySelector('[data-victory-title]');
    this.victoryNewsEl = el.querySelector('[data-victory-news]');
    this.victoryStatsEl = el.querySelector('[data-victory-stats]');
    this.victoryBountyEl = el.querySelector('[data-victory-bounty]');
    this.victoryGainEl = el.querySelector('[data-victory-gain]');
    this.islandNameEl = el.querySelector('[data-voyage-island]');
  }

  private populateVictoryCard(): void {
    const opts = this.options;
    if (!opts || !this.overlay) return;
    const v = opts.victory;
    if (v) {
      if (this.victoryTitleEl) {
        this.victoryTitleEl.textContent =
          v.island === 6 ? 'FINAL ISLAND CLEAR!' : `ISLAND ${v.island} CLEAR!`;
      }
      const bold = (text: string): HTMLElement => {
        const el = document.createElement('b');
        el.textContent = text;
        return el;
      };
      if (this.victoryNewsEl) this.victoryNewsEl.textContent = ISLAND_LORE[v.island].news;
      if (this.victoryStatsEl) {
        this.victoryStatsEl.replaceChildren(
          document.createTextNode('K.O. '),
          bold(String(v.koCount)),
          document.createTextNode(' · Best K.O. '),
          bold(String(v.bestKo)),
          document.createTextNode(' · XP gained '),
          bold(`+${v.xpGain}`),
        );
      }
      if (this.victoryBountyEl) this.victoryBountyEl.textContent = formatBounty(v.bounty);
      if (this.victoryGainEl) this.victoryGainEl.textContent = `Bounty +${formatBounty(v.bountyGain)}`;
    }
    if (this.islandNameEl) this.islandNameEl.textContent = opts.toIslandName;
  }

  private syncPhaseDom(): void {
    const overlay = this.overlay;
    const opts = this.options;
    if (!overlay || !opts) return;
    const phase = this.phases[this.phaseIndex]?.name ?? 'teleport';
    overlay.dataset.phase = phase;
    overlay.dataset.mode = opts.mode;
    overlay.dataset.reduceMotion = opts.reduceMotion ? '1' : '0';
  }

  private updateDom(progress: number): void {
    const overlay = this.overlay;
    const opts = this.options;
    if (!overlay || !opts) return;
    const phase = this.phases[this.phaseIndex]?.name ?? 'teleport';
    const fade = this.fadeEl;
    const swirl = this.swirlEl;
    const fist = this.fistEl;
    const hat = this.hatEl;
    const needle = this.needleEl;
    const title = this.titleEl;
    const skip = this.skipEl;
    const skipFill = this.skipFillEl;
    if (!fade || !swirl || !fist || !hat || !needle || !title || !skip || !skipFill) return;

    if (opts.reduceMotion && phase === 'teleport') {
      // Simple fade transition only.
      fade.style.opacity = String(Math.min(1, progress * 2) * (1 - Math.max(0, (progress - 0.7) / 0.3)));
    } else {
      fade.style.opacity = '0';
    }

    if (phase === 'teleport' && !opts.reduceMotion) {
      // Fist raise + hat spin + radial white-gold swirl wipe
      const p = progress;
      const wipe = p < 0.5 ? p * 2 : 1 - (p - 0.5) * 2;
      swirl.style.opacity = String(Math.min(1, wipe * 1.4));
      swirl.style.transform = `translate(-50%, -50%) scale(${0.25 + p * 2.8}) rotate(${p * 420}deg)`;
      fist.style.opacity = String(Math.sin(p * Math.PI));
      fist.style.transform = `translate(-50%, -50%) translateY(${(1 - p) * 90}px) rotate(${-18 + p * 18}deg) scale(${0.7 + p * 0.6})`;
      hat.style.opacity = String(Math.sin(p * Math.PI));
      hat.style.transform = `translate(-50%, -50%) rotate(${p * 720}deg) scale(${0.8 + Math.sin(p * Math.PI) * 0.35})`;
    } else {
      swirl.style.opacity = '0';
      fist.style.opacity = '0';
      hat.style.opacity = '0';
    }

    if (phase === 'sailing' || phase === 'arrival') {
      // Compass needle eases toward north, with a little wobble while sailing.
      const settle = phase === 'sailing' ? Math.min(1, progress * 1.15) : 1;
      const wobble = phase === 'sailing' ? Math.sin(this.time * 5.2) * (1 - progress) * 28 : 0;
      needle.style.transform = `rotate(${(1 - settle) * 300 + wobble}deg)`;
      const cardFade = phase === 'arrival' ? Math.max(0, 1 - progress * 2.6) : 1;
      title.style.opacity = String(cardFade);
    } else {
      title.style.opacity = '0';
    }

    const canSkip = !opts.reduceMotion && this.totalElapsed >= 3 && phase !== 'victory';
    skip.classList.toggle('visible', canSkip);
    skipFill.style.width = `${Math.min(1, this.skipHold) * 100}%`;
  }

  public finish(): void {
    this._active = false;
    this._finished = true;
    if (this.overlay) {
      this.overlay.classList.remove('active');
      this.overlay.dataset.phase = 'done';
    }
  }

  /** Game calls this after handling `finished`, to release GPU resources. */
  public stopSceneOnly(): void {
    if (this.scene) {
      this.scene.dispose();
      this.scene = null;
    }
  }

  public hide(): void {
    this._active = false;
    if (this.overlay) this.overlay.classList.remove('active');
    this.stopSceneOnly();
  }

  public dispose(): void {
    this.hide();
    if (this.overlay) {
      this.overlay.remove();
      this.overlay = null;
    }
  }
}
