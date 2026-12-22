export interface DebugEnemyInfo {
  id: string;
  kind: string;
  state: string;
  distHome: number;
  hp: number;
  maxHp: number;
}

export interface DebugSnapshot {
  fps: number;
  island: number;
  level: number;
  xpTotal: number;
  xpIntoLevel: number;
  xpNeed: number;
  gear: number;
  lockout: string;
  enemies: DebugEnemyInfo[];
}

/** `?debug=1` overlay: FPS, AI states, home distance, island, level/XP, gear lockout. */
export class DebugOverlay {
  private readonly el: HTMLElement;
  private readonly summaryLine: HTMLElement;
  private readonly statusLine: HTMLElement;
  private readonly enemiesEl: HTMLElement;
  private visible = false;

  constructor(container: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'debug-overlay';
    this.el.style.display = 'none';
    this.summaryLine = document.createElement('div');
    this.statusLine = document.createElement('div');
    this.enemiesEl = document.createElement('div');
    this.enemiesEl.className = 'debug-enemies';
    this.el.append(this.summaryLine, this.statusLine, this.enemiesEl);
    container.appendChild(this.el);
  }

  public enable(): void {
    this.visible = true;
    this.el.style.display = 'block';
  }

  public get enabled(): boolean {
    return this.visible;
  }

  public update(s: DebugSnapshot): void {
    if (!this.visible) return;
    const debugLabel = document.createElement('b');
    debugLabel.textContent = 'DEBUG';
    this.summaryLine.replaceChildren(
      debugLabel,
      document.createTextNode(
        ` FPS ${s.fps.toFixed(0)} | Island ${s.island} | LV ${s.level} | XP ${s.xpIntoLevel}/${s.xpNeed} (total ${s.xpTotal})`,
      ),
    );
    this.statusLine.textContent = `Gear ${s.gear} | Lockout: ${s.lockout} | Active enemies: ${s.enemies.length}`;
    this.enemiesEl.replaceChildren();
    if (s.enemies.length === 0) {
      const empty = document.createElement('div');
      empty.textContent = 'No active enemies';
      this.enemiesEl.appendChild(empty);
      return;
    }
    for (const e of s.enemies) {
      const row = document.createElement('div');
      const state = document.createElement('b');
      state.textContent = e.state;
      row.append(
        document.createTextNode(`${e.id} [${e.kind}] `),
        state,
        document.createTextNode(` home:${e.distHome.toFixed(1)} hp:${Math.round(e.hp)}/${e.maxHp}`),
      );
      this.enemiesEl.appendChild(row);
    }
  }

  public dispose(): void {
    this.el.remove();
  }
}
