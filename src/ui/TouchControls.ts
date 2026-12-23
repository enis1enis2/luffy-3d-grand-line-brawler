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
  onCameraRotate: (dir: 'left' | 'right') => void;
  onCameraReset: () => void;
  onFinisher: () => void;
  onMute: () => void;
}

type StickPointer = 'stick' | 'action';

export class TouchControls {
  public readonly root: HTMLElement;
  public moveX = 0;
  public moveY = 0;
  public visible = false;

  private readonly stickBase: HTMLElement;
  private readonly stickKnob: HTMLElement;
  // pointerId -> 'stick' | 'action'. Supports simultaneous stick + action
  // touches (10+ simultaneous pointers on IR multi-touch boards).
  private readonly activePointers = new Map<number, StickPointer>();
  private stickCenterX = 0;
  private stickCenterY = 0;
  private readonly maxRadius = 42;
  private lastGearState = '';
  private lastArmamentState: boolean | null = null;
  private lastStanceState: boolean | null = null;
  private lastMuteState: boolean | null = null;
  private readonly abort = new AbortController();

  constructor(container: HTMLElement, actions: TouchActions) {
    this.root = document.createElement('div');
    this.root.className = 'touch-controls';
    this.root.innerHTML = `
      <div class="touch-stick" data-stick>
        <div class="touch-knob" data-knob></div>
      </div>

      <!-- Camera cluster: rotate left / right + center reset (below stick on coarse screens). -->
      <div class="touch-cam">
        <button type="button" class="t-btn t-cam" data-cam="left">CAM L</button>
        <button type="button" class="t-btn t-cam" data-cam="right">CAM R</button>
        <button type="button" class="t-btn t-cam t-cam-reset" data-cam="reset">CENTER</button>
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
          <button type="button" class="t-btn t-md t-finisher" data-act="finisher">FIN</button>
          <button type="button" class="t-btn t-md t-mute" data-act="mute">MUTE</button>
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

    // Virtual joystick pointer events (unified Pointer Events).
    this.stickBase.addEventListener(
      'pointerdown',
      this.onStickStart,
      { passive: false, signal: this.abort.signal },
    );
    window.addEventListener(
      'pointermove',
      this.onStickMove,
      { passive: false, signal: this.abort.signal },
    );
    window.addEventListener(
      'pointerup',
      this.onStickEnd,
      { signal: this.abort.signal },
    );
    window.addEventListener(
      'pointercancel',
      this.onStickEnd,
      { signal: this.abort.signal },
    );
    this.stickBase.addEventListener(
      'lostpointercapture',
      this.onStickEnd,
      { signal: this.abort.signal },
    );

    // Action button bindings — pointerdown covers touch/pen/mouse; mousedown
    // is kept as a fallback for programmatic MouseEvent dispatch (tests) and
    // browsers that synthesize mouse events without pointer events.
    const bind = (selector: string, fn: () => void) => {
      const btn = this.root.querySelector(selector);
      if (!btn) return;
      // Per-button debounce: simultaneous multi-touch on two buttons still works.
      let lastPressTime = 0;
      const handler = (e: Event) => {
        const now = performance.now();
        if (now - lastPressTime < 50) return;
        lastPressTime = now;
        e.preventDefault();
        fn();
      };
      btn.addEventListener(
        'pointerdown',
        handler,
        { passive: false, signal: this.abort.signal },
      );
      btn.addEventListener(
        'mousedown',
        handler,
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
      finisher: actions.onFinisher,
      mute: actions.onMute,
    };
    for (const [key, fn] of Object.entries(actionByKey)) {
      bind(`[data-act="${key}"]`, fn);
    }

    // Camera rotate / reset buttons (bind separately since they take an arg).
    const bindCam = (selector: string, dir: 'left' | 'right' | 'reset'): void => {
      const btn = this.root.querySelector(selector);
      if (!btn) return;
      let lastPressTime = 0;
      const handler = (e: Event) => {
        const now = performance.now();
        if (now - lastPressTime < 50) return;
        lastPressTime = now;
        e.preventDefault();
        if (dir === 'reset') {
          actions.onCameraReset();
        } else {
          actions.onCameraRotate(dir);
        }
      };
      btn.addEventListener(
        'pointerdown',
        handler,
        { passive: false, signal: this.abort.signal },
      );
      btn.addEventListener(
        'mousedown',
        handler,
        { signal: this.abort.signal },
      );
    };
    bindCam('[data-cam="left"]', 'left');
    bindCam('[data-cam="right"]', 'right');
    bindCam('[data-cam="reset"]', 'reset');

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
      for (const [id, kind] of this.activePointers) {
        if (kind === 'stick') {
          try { this.stickBase.releasePointerCapture(id); } catch { /* not captured */ }
          this.activePointers.delete(id);
        }
      }
    }
  }

  public toggle(): void {
    this.setVisible(!this.visible);
  }

  public dispose(): void {
    this.setVisible(false);
    this.abort.abort();
    this.root.remove();
    this.activePointers.clear();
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

  public setMuteState(muted: boolean): void {
    if (muted === this.lastMuteState) return;
    this.lastMuteState = muted;
    const btn = this.root.querySelector('[data-act="mute"]') as HTMLElement;
    if (!btn) return;
    btn.dataset.muted = muted ? '1' : '0';
  }

  private onStickStart = (e: PointerEvent): void => {
    e.preventDefault();
    // Only one pointer drives the stick at a time.
    if ([...this.activePointers.values()].includes('stick')) return;
    this.activePointers.set(e.pointerId, 'stick');
    try { this.stickBase.setPointerCapture(e.pointerId); } catch { /* unsupported */ }
    const rect = this.stickBase.getBoundingClientRect();
    this.stickCenterX = rect.left + rect.width / 2;
    this.stickCenterY = rect.top + rect.height / 2;
    this.updateStick(e.clientX, e.clientY);
  };

  private onStickMove = (e: PointerEvent): void => {
    if (this.activePointers.get(e.pointerId) !== 'stick') return;
    e.preventDefault();
    this.updateStick(e.clientX, e.clientY);
  };

  private onStickEnd = (e: PointerEvent): void => {
    if (this.activePointers.get(e.pointerId) !== 'stick') return;
    this.activePointers.delete(e.pointerId);
    try { this.stickBase.releasePointerCapture(e.pointerId); } catch { /* not captured */ }
    this.moveX = 0;
    this.moveY = 0;
    this.stickKnob.style.transform = 'translate(-50%, -50%)';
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
