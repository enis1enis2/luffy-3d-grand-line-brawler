import type { GearLevel } from '../core/types';

export interface TouchActions {
  onPistol: () => void;
  onGatling: () => void;
  onBazooka: () => void;
  onJump: () => void;
  onDash: () => void;
  onHaki: () => void;
  onArmament: () => void;
  onRocket: () => void;
  onLock: () => void;
  onBalloon: () => void;
  onStance: () => void;
  onGear: (gear: GearLevel) => void;
}

export class TouchControls {
  public readonly root: HTMLElement;
  public moveX = 0;
  public moveY = 0;
  public visible = false;

  private readonly stickBase: HTMLElement;
  private readonly stickKnob: HTMLElement;
  private activeTouchId: number | null = null;
  private stickCenterX = 0;
  private stickCenterY = 0;
  private readonly maxRadius = 42;
  private lastGearState = '';
  private lastArmamentState: boolean | null = null;
  private lastStanceState: boolean | null = null;
  private readonly abort = new AbortController();

  constructor(container: HTMLElement, actions: TouchActions) {
    this.root = document.createElement('div');
    this.root.className = 'touch-controls';
    this.root.innerHTML = `
      <div class="touch-stick" data-stick>
        <div class="touch-knob" data-knob></div>
      </div>

      <div class="touch-right">
        <div class="touch-gears">
          <button type="button" class="t-btn t-gear" data-gear="1">G1</button>
          <button type="button" class="t-btn t-gear" data-gear="2">G2</button>
          <button type="button" class="t-btn t-gear" data-gear="3">G3</button>
          <button type="button" class="t-btn t-gear" data-gear="4">G4</button>
          <button type="button" class="t-btn t-gear" data-gear="5">G5</button>
        </div>

        <div class="touch-actions">
          <button type="button" class="t-btn t-sm" data-act="lock">LOCK</button>
          <button type="button" class="t-btn t-sm" data-act="rocket">RCKT</button>
          <button type="button" class="t-btn t-sm t-haki" data-act="haki">HAKI</button>
          <button type="button" class="t-btn t-sm t-balloon" data-act="balloon">BALN</button>
          <button type="button" class="t-btn t-sm" data-act="dash">DASH</button>
          <button type="button" class="t-btn t-sm t-armament" data-act="armament">ARM</button>
          <button type="button" class="t-btn t-md" data-act="jump">JUMP</button>
          <button type="button" class="t-btn t-sm t-stance" data-act="stance">STNC</button>
          <button type="button" class="t-btn t-atk t-pistol" data-act="pistol">PISTOL</button>
          <button type="button" class="t-btn t-md t-atk" data-act="bazooka">BAZK</button>
          <button type="button" class="t-btn t-md t-atk" data-act="gatling">GATL</button>
        </div>
      </div>
    `;
    container.appendChild(this.root);

    this.stickBase = this.root.querySelector('[data-stick]')!;
    this.stickKnob = this.root.querySelector('[data-knob]')!;

    // Auto-show on coarse pointer / touch devices
    const isTouch =
      window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window;
    this.setVisible(isTouch);

    // Virtual joystick events
    this.stickBase.addEventListener('touchstart', this.onStickStart, {
      passive: false,
      signal: this.abort.signal,
    });
    window.addEventListener('touchmove', this.onStickMove, {
      passive: false,
      signal: this.abort.signal,
    });
    window.addEventListener('touchend', this.onStickEnd, { signal: this.abort.signal });
    window.addEventListener('touchcancel', this.onStickEnd, { signal: this.abort.signal });

    // Action button bindings
    const bind = (selector: string, fn: () => void) => {
      const btn = this.root.querySelector(selector);
      if (!btn) return;
      btn.addEventListener(
        'touchstart',
        (e) => {
          e.preventDefault();
          fn();
        },
        { passive: false, signal: this.abort.signal },
      );
      btn.addEventListener(
        'mousedown',
        (e) => {
          e.preventDefault();
          fn();
        },
        { signal: this.abort.signal },
      );
    };

    const actionByKey: Record<string, () => void> = {
      pistol: actions.onPistol,
      gatling: actions.onGatling,
      bazooka: actions.onBazooka,
      jump: actions.onJump,
      dash: actions.onDash,
      haki: actions.onHaki,
      armament: actions.onArmament,
      rocket: actions.onRocket,
      lock: actions.onLock,
      balloon: actions.onBalloon,
      stance: actions.onStance,
    };
    for (const [key, fn] of Object.entries(actionByKey)) {
      bind(`[data-act="${key}"]`, fn);
    }

    for (const g of [1, 2, 3, 4, 5] as GearLevel[]) {
      bind(`[data-gear="${g}"]`, () => actions.onGear(g));
    }
  }

  public setVisible(show: boolean): void {
    this.visible = show;
    this.root.classList.toggle('visible', show);
    this.root.parentElement?.classList.toggle('touch-active', show);
    if (!show) {
      this.moveX = 0;
      this.moveY = 0;
      this.stickKnob.style.transform = 'translate(-50%, -50%)';
    }
  }

  public toggle(): void {
    this.setVisible(!this.visible);
  }

  public dispose(): void {
    this.setVisible(false);
    this.abort.abort();
    this.root.remove();
  }

  public setArmamentState(active: boolean): void {
    if (active === this.lastArmamentState) return;
    this.lastArmamentState = active;
    const btn = this.root.querySelector('[data-act="armament"]');
    btn?.classList.toggle('active', active);
  }

  public setStanceState(available: boolean): void {
    if (available === this.lastStanceState) return;
    this.lastStanceState = available;
    const btn = this.root.querySelector('[data-act="stance"]');
    btn?.classList.toggle('active', available);
  }

  public setGearState(current: GearLevel, maxUnlocked: GearLevel): void {
    const key = `${current}:${maxUnlocked}`;
    if (key === this.lastGearState) return;
    this.lastGearState = key;
    for (const g of [1, 2, 3, 4, 5] as GearLevel[]) {
      const btn = this.root.querySelector(`[data-gear="${g}"]`);
      if (!btn) continue;
      btn.classList.toggle('locked', g > maxUnlocked);
      btn.classList.toggle('active', g === current);
    }
  }

  private onStickStart = (e: TouchEvent): void => {
    e.preventDefault();
    if (this.activeTouchId !== null) return;
    const t = e.changedTouches[0];
    this.activeTouchId = t.identifier;
    const rect = this.stickBase.getBoundingClientRect();
    this.stickCenterX = rect.left + rect.width / 2;
    this.stickCenterY = rect.top + rect.height / 2;
    this.updateStick(t.clientX, t.clientY);
  };

  private onStickMove = (e: TouchEvent): void => {
    if (this.activeTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === this.activeTouchId) {
        e.preventDefault();
        this.updateStick(t.clientX, t.clientY);
        break;
      }
    }
  };

  private onStickEnd = (e: TouchEvent): void => {
    if (this.activeTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === this.activeTouchId) {
        this.activeTouchId = null;
        this.moveX = 0;
        this.moveY = 0;
        this.stickKnob.style.transform = 'translate(-50%, -50%)';
        break;
      }
    }
  };

  private updateStick(clientX: number, clientY: number): void {
    let dx = clientX - this.stickCenterX;
    let dy = clientY - this.stickCenterY;
    const dist = Math.hypot(dx, dy);
    if (dist > this.maxRadius) {
      dx = (dx / dist) * this.maxRadius;
      dy = (dy / dist) * this.maxRadius;
    }
    this.moveX = dx / this.maxRadius;
    this.moveY = -dy / this.maxRadius; // up is positive forward
    this.stickKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  }
}
