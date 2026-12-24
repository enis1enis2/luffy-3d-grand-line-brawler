export const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.05;

export class GameLoop {
  private rafId = 0;
  private lastTime = 0;
  private accumulator = 0;
  private running = false;

  private readonly onFixedUpdate: (dt: number) => void;
  private readonly onRender: (alpha: number, frameDt: number, rawFrameDt: number) => void;

  constructor(
    onFixedUpdate: (dt: number) => void,
    onRender: (alpha: number, frameDt: number, rawFrameDt: number) => void,
  ) {
    this.onFixedUpdate = onFixedUpdate;
    this.onRender = onRender;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  public stop(): void {
    if (!this.running) return;
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  private tick = (now: number): void => {
    if (!this.running) return;

    // rawFrameDt is the true frame time; frameDt is clamped so a long pause does not
    // trigger a burst of fixed steps. Use rawFrameDt for FPS reporting.
    const rawFrameDt = Math.max(0, (now - this.lastTime) / 1000);
    const frameDt = Math.min(rawFrameDt, MAX_FRAME_DT);
    this.lastTime = now;
    this.accumulator += frameDt;

    while (this.accumulator >= FIXED_DT) {
      this.onFixedUpdate(FIXED_DT);
      this.accumulator -= FIXED_DT;
    }

    const alpha = this.accumulator / FIXED_DT;
    this.onRender(alpha, frameDt, rawFrameDt);

    this.rafId = requestAnimationFrame(this.tick);
  };
}
