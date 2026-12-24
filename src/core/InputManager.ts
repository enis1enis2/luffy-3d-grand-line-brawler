export class InputManager {
  private keys = new Set<string>();
  private justPressedKeys = new Set<string>();
  private mouseDeltaX = 0;
  private mouseDeltaY = 0;
  private readonly mouseDeltaOut = { dx: 0, dy: 0 };
  private leftClickQueued = false;
  private rightClickQueued = false;
  private isPointerLocked = false;
  private isDragging = false;
  private dragPointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  // Multi-pointer tracking keyed by pointerId for IR multi-touch (10+ points).
  private readonly activePointers = new Map<number, { x: number; y: number }>();
  private element: HTMLElement;
  private onPointerLockChange?: (locked: boolean) => void;
  private readonly abort = new AbortController();

  constructor(element: HTMLElement, onPointerLockChange?: (locked: boolean) => void) {
    this.element = element;
    this.onPointerLockChange = onPointerLockChange;

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    this.element.addEventListener('mousedown', this.handleMouseDown);
    this.element.addEventListener('contextmenu', this.handleContextMenu);

    // Unified Pointer Events for touch / pen / mouse on IR multi-touch surfaces.
    // touch-action: none is set on the canvas in Game.ts so the browser does not
    // scroll/zoom/select; we still call preventDefault() to be safe.
    this.element.addEventListener(
      'pointerdown',
      this.handlePointerDown,
      { passive: false, signal: this.abort.signal },
    );
    window.addEventListener(
      'pointermove',
      this.handlePointerMove,
      { passive: false, signal: this.abort.signal },
    );
    window.addEventListener(
      'pointerup',
      this.handlePointerUp,
      { signal: this.abort.signal },
    );
    window.addEventListener(
      'pointercancel',
      this.handlePointerCancel,
      { signal: this.abort.signal },
    );
    window.addEventListener(
      'pointerleave',
      this.handlePointerCancel,
      { signal: this.abort.signal },
    );
  }

  public requestPointerLock(): void {
    try {
      if (document.pointerLockElement !== this.element) {
        const lock = this.element.requestPointerLock?.() as unknown;
        if (lock instanceof Promise) {
          lock.catch(() => {
            // Fallback to drag-orbit if pointer lock is refused
          });
        }
      }
    } catch {
      // Fallback to drag-orbit if pointer lock is blocked
    }
  }

  public get pointerLocked(): boolean {
    return this.isPointerLocked;
  }

  public isDown(code: string): boolean {
    return this.keys.has(code);
  }

  public wasJustPressed(code: string): boolean {
    return this.justPressedKeys.has(code);
  }

  public consumeMouseDelta(): { dx: number; dy: number } {
    this.mouseDeltaOut.dx = this.mouseDeltaX;
    this.mouseDeltaOut.dy = this.mouseDeltaY;
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    return this.mouseDeltaOut;
  }

  /** Returns the most recent pointer position for a given pointerId, or null. */
  public getPointer(pointerId: number): { x: number; y: number } | null {
    return this.activePointers.get(pointerId) ?? null;
  }

  /** Returns all active pointers (useful for multi-touch gesture tracking). */
  public getActivePointers(): Map<number, { x: number; y: number }> {
    return this.activePointers;
  }

  public consumeLeftClick(): boolean {
    const v = this.leftClickQueued;
    this.leftClickQueued = false;
    return v;
  }

  public consumeRightClick(): boolean {
    const v = this.rightClickQueued;
    this.rightClickQueued = false;
    return v;
  }

  public endFixedStep(): void {
    this.justPressedKeys.clear();
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    this.element.removeEventListener('mousedown', this.handleMouseDown);
    this.element.removeEventListener('contextmenu', this.handleContextMenu);
    this.element.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerCancel);
    window.removeEventListener('pointerleave', this.handlePointerCancel);
    this.abort.abort();
    this.activePointers.clear();
  }

  private isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    return (
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable
    );
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.isTypingTarget(e.target) && e.code !== 'Escape') return;
    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }
    if (!this.keys.has(e.code)) {
      this.justPressedKeys.add(e.code);
    }
    this.keys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.leftClickQueued = true;
      this.isDragging = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else if (e.button === 2) {
      this.rightClickQueued = true;
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.isDragging = false;
    }
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.isPointerLocked) {
      this.mouseDeltaX += e.movementX;
      this.mouseDeltaY += e.movementY;
    } else if (this.isDragging) {
      this.mouseDeltaX += e.clientX - this.lastPointerX;
      this.mouseDeltaY += e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    e.preventDefault();
    const existing = this.activePointers.get(e.pointerId);
    if (existing) {
      existing.x = e.clientX;
      existing.y = e.clientY;
    } else {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (e.button === 0) {
      this.leftClickQueued = true;
      this.isDragging = true;
      this.dragPointerId = e.pointerId;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else if (e.button === 2) {
      this.rightClickQueued = true;
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    e.preventDefault();
    const existing = this.activePointers.get(e.pointerId);
    if (existing) {
      existing.x = e.clientX;
      existing.y = e.clientY;
    } else {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (this.isPointerLocked) {
      this.mouseDeltaX += e.movementX;
      this.mouseDeltaY += e.movementY;
    } else if (this.isDragging && e.pointerId === this.dragPointerId) {
      // Drag-orbit: only the pointer that started the drag moves the camera.
      this.mouseDeltaX += e.clientX - this.lastPointerX;
      this.mouseDeltaY += e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    if (e.button === 0 && e.pointerId === this.dragPointerId) {
      this.isDragging = false;
      this.dragPointerId = null;
    }
  };

  private handlePointerCancel = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    if (e.pointerId === this.dragPointerId) {
      this.isDragging = false;
      this.dragPointerId = null;
    }
  };

  private handlePointerLockChange = (): void => {
    this.isPointerLocked = document.pointerLockElement === this.element;
    this.onPointerLockChange?.(this.isPointerLocked);
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.justPressedKeys.clear();
    this.isDragging = false;
    this.dragPointerId = null;
    this.activePointers.clear();
  };
}
