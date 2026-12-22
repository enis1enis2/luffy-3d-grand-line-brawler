// Headless smoke test for the built game (dist/).
// Serves dist/ locally, launches a Chromium-based browser (Edge or Chrome) in
// headless mode, and talks to it over the DevTools protocol using Node's
// built-in WebSocket/fetch. No extra npm dependencies are required.
//
// Usage: npm run build && npm run test:smoke
// Optional: set BROWSER_PATH to a Chromium-based executable.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const HOST = '127.0.0.1';
const HTTP_PORT = 4179;
const DEBUG_PORT = 9333;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
};

function log(step, msg) {
  console.log(`[smoke] ${step}: ${msg}`);
}

function findBrowser() {
  const candidates = [
    process.env.BROWSER_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) ?? null;
}

function startStaticServer() {
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    const rel = urlPath === '/' ? '/index.html' : urlPath;
    const filePath = path.join(DIST, rel);
    if (!filePath.startsWith(DIST)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    let target = filePath;
    if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
      target = path.join(DIST, 'index.html');
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(target).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(HTTP_PORT, HOST, () => resolve(server));
  });
}

async function waitForDebugger(port, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://${HOST}:${port}/json/version`);
      if (res.ok) {
        const data = await res.json();
        if (data.webSocketDebuggerUrl) return data.webSocketDebuggerUrl;
      }
    } catch {
      // not ready yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Browser DevTools endpoint did not start');
}

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', (e) => reject(e));
    });
    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else resolve(msg.result);
        return;
      }
      if (msg.method) {
        const key = `${msg.sessionId ?? ''}:${msg.method}`;
        for (const fn of this.listeners.get(key) ?? []) fn(msg.params);
      }
    });
  }

  on(method, fn, sessionId = '') {
    const key = `${sessionId}:${method}`;
    if (!this.listeners.has(key)) this.listeners.set(key, []);
    this.listeners.get(key).push(fn);
  }

  async send(method, params = {}, sessionId = undefined) {
    await this.ready;
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

async function main() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    throw new Error('dist/index.html not found. Run "npm run build" first.');
  }
  const browserPath = findBrowser();
  if (!browserPath) {
    throw new Error('No Chromium-based browser found. Set BROWSER_PATH.');
  }

  const server = await startStaticServer();
  log('server', `serving dist/ at http://${HOST}:${HTTP_PORT}`);

  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'luffy-smoke-'));
  const browser = spawn(
    browserPath,
    [
      '--headless=new',
      '--disable-gpu',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--disable-extensions',
      '--no-first-run',
      '--no-default-browser-check',
      '--mute-audio',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--window-size=1280,720',
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${profileDir}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  let cdp = null;
  const errors = [];
  let exitCode = 1;

  try {
    const wsUrl = await waitForDebugger(DEBUG_PORT, 15000);
    cdp = new CDP(wsUrl);
    await cdp.ready;

    const { targetId } = await cdp.send('Target.createTarget', {
      url: `http://${HOST}:${HTTP_PORT}/?debug=1`,
    });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });

    cdp.on(
      'Runtime.exceptionThrown',
      (p) => {
        const d = p.exceptionDetails;
        const text = d?.exception?.description || d?.text || 'Unknown exception';
        errors.push(`exception: ${text}`);
      },
      sessionId,
    );
    cdp.on(
      'Runtime.consoleAPICalled',
      (p) => {
        if (p.type === 'error') {
          const text = (p.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
          errors.push(`console.error: ${text}`);
        }
      },
      sessionId,
    );
    cdp.on(
      'Log.entryAdded',
      (p) => {
        if (p.entry?.level === 'error') {
          errors.push(`log.error: ${p.entry.text}`);
        }
      },
      sessionId,
    );

    await cdp.send('Runtime.enable', {}, sessionId);
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Log.enable', {}, sessionId);
    await cdp.send('Page.bringToFront', {}, sessionId);
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }, sessionId);

    const evaluate = async (expression) => {
      const res = await cdp.send(
        'Runtime.evaluate',
        { expression, returnByValue: true, awaitPromise: true },
        sessionId,
      );
      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.text || 'evaluate failed');
      }
      return res.result?.value;
    };

    const waitFor = async (expression, timeoutMs, label) => {
      const start = Date.now();
      let last;
      while (Date.now() - start < timeoutMs) {
        try {
          last = await evaluate(expression);
          if (last) return last;
        } catch {
          // page not ready
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      throw new Error(`Timed out waiting for ${label} (last value: ${JSON.stringify(last)})`);
    };

    // Wait for the title screen to render.
    await waitFor(
      `document.querySelector('.hud')?.dataset.screen === 'TITLE' && document.querySelector('[data-title-overlay]')?.classList.contains('visible')`,
      15000,
      'title screen',
    );
    const titleState = await evaluate(`(() => {
      const hud = document.querySelector('.hud');
      const title = document.querySelector('[data-title-overlay]');
      const debug = document.querySelector('.debug-overlay');
      const canvas = document.querySelector('canvas');
      return {
        title: document.title,
        screen: hud?.dataset.screen ?? null,
        titleVisible: !!title?.classList.contains('visible'),
        playButtons: document.querySelectorAll('[data-play]').length,
        playLabels: Array.from(document.querySelectorAll('[data-play]')).map((b) => b.textContent),
        hasCanvas: !!canvas && canvas.width > 0 && canvas.height > 0,
        hasMinimap: !!document.querySelector('canvas.minimap'),
        hasBars: document.querySelectorAll('.bar-fill').length,
        hasArmTag: !!document.querySelector('[data-arm]'),
        hasDebug: !!debug && debug.style.display === 'block',
        hasWaterPrompt: !!document.querySelector('[data-water-prompt]'),
        hasObjective: !!document.querySelector('[data-objective]'),
      };
    })()`);

    log('title', JSON.stringify(titleState));
    if (titleState.screen !== 'TITLE') throw new Error('HUD is not on TITLE screen');
    if (!titleState.hasCanvas) throw new Error('Main canvas missing');
    if (titleState.playButtons !== 6) throw new Error(`Expected 6 island buttons, got ${titleState.playButtons}`);
    if (!titleState.hasMinimap) throw new Error('Minimap canvas missing');
    if (!titleState.hasBars) throw new Error('HUD bars missing');
    if (!titleState.hasArmTag) throw new Error('Armament tag missing');
    if (!titleState.hasObjective) throw new Error('Objective text missing');
    if (!titleState.hasWaterPrompt) throw new Error('Water prompt missing');
    if (!titleState.hasDebug) throw new Error('Debug overlay not enabled by ?debug=1');

    // Ship Settings labels must update live, and Reduce Motion must toggle both ways.
    await evaluate(`document.querySelector('[data-settings-btn]').click(); true`);
    await waitFor(
      `document.querySelector('[data-panel-overlay]')?.classList.contains('visible') && !!document.querySelector('[data-panel-body] [data-reduce-motion]')`,
      3000,
      'settings panel',
    );
    await evaluate(`document.querySelector('[data-panel-body] [data-reduce-motion]').click(); true`);
    await waitFor(
      `document.querySelector('[data-panel-body] [data-reduce-motion]')?.textContent?.includes('ON')`,
      2000,
      'reduce motion ON label',
    );
    await evaluate(`document.querySelector('[data-panel-body] [data-reduce-motion]').click(); true`);
    await waitFor(
      `document.querySelector('[data-panel-body] [data-reduce-motion]')?.textContent?.includes('OFF')`,
      2000,
      'reduce motion OFF label',
    );
    await evaluate(`document.querySelector('[data-panel-body] [data-audio="muted"]').click(); true`);
    await waitFor(
      `document.querySelector('[data-panel-body] [data-audio="muted"]')?.textContent?.includes('OFF')`,
      2000,
      'muted label OFF',
    );
    await evaluate(`document.querySelector('[data-panel-body] [data-audio="muted"]').click(); true`);
    await waitFor(
      `document.querySelector('[data-panel-body] [data-audio="muted"]')?.textContent?.includes('ON')`,
      2000,
      'muted label ON',
    );
    log('settings', 'live labels and Reduce Motion toggle OK');
    await evaluate(`document.querySelector('[data-panel-body] [data-close-panel]').click(); true`);
    await waitFor(
      `!document.querySelector('[data-panel-overlay]')?.classList.contains('visible')`,
      2000,
      'settings panel close',
    );

    // Start Island 1: this plays the cold-open voyage and then loads the island.
    await evaluate(`document.querySelector('[data-play="1"]').click(); true`);
    await waitFor(
      `document.querySelector('.voyage-overlay')?.classList.contains('active') === true || document.querySelector('.hud')?.dataset.screen === 'PLAYING'`,
      5000,
      'cold-open voyage start',
    );
    const voyagePhase = await evaluate(`document.querySelector('.voyage-overlay')?.dataset.phase ?? null`);
    log('voyage', `started (phase=${voyagePhase})`);
    await new Promise((r) => setTimeout(r, 2500));
    const voyageMid = await evaluate(`(() => ({
      phase: document.querySelector('.voyage-overlay')?.dataset.phase ?? null,
      screen: document.querySelector('.hud')?.dataset.screen ?? null,
      debug: document.querySelector('.debug-overlay')?.textContent?.trim().slice(0, 120) ?? null,
    }))()`);
    log('voyage-mid', JSON.stringify(voyageMid));

    try {
      await waitFor(`document.querySelector('.hud')?.dataset.screen === 'PLAYING'`, 60000, 'Island 1 gameplay');
    } catch (err) {
      const state = await evaluate(`(() => ({
        screen: document.querySelector('.hud')?.dataset.screen,
        phase: document.querySelector('.voyage-overlay')?.dataset.phase,
        active: document.querySelector('.voyage-overlay')?.classList.contains('active'),
        debug: document.querySelector('.debug-overlay')?.textContent?.slice(0, 160),
        visibility: document.visibilityState,
        canvas: document.querySelector('canvas')?.toDataURL?.()?.length ?? 0,
      }))()`);
      throw new Error(`${err instanceof Error ? err.message : err} | state=${JSON.stringify(state)}`);
    }
    await new Promise((r) => setTimeout(r, 1200));

    const playState = await evaluate(`(() => {
      const hud = document.querySelector('.hud');
      const debug = document.querySelector('.debug-overlay');
      return {
        screen: hud?.dataset.screen ?? null,
        gearTag: document.querySelector('[data-gear]')?.textContent ?? null,
        islandTag: document.querySelector('[data-island-tag]')?.textContent ?? null,
        levelTag: document.querySelector('[data-level]')?.textContent ?? null,
        campsLabel: document.querySelector('[data-stage-label]')?.textContent ?? null,
        objective: document.querySelector('[data-objective]')?.textContent ?? null,
        enemyPanel: document.querySelector('[data-enemy-name]')?.textContent ?? null,
        debugText: debug?.textContent?.trim().slice(0, 220) ?? null,
        voyageActive: !!document.querySelector('.voyage-overlay.active'),
      };
    })()`);

    log('island1', JSON.stringify(playState));
    if (playState.screen !== 'PLAYING') throw new Error('Did not reach PLAYING after cold open');
    if (playState.voyageActive) throw new Error('Voyage overlay still active after arrival');
    if (!playState.campsLabel || !playState.campsLabel.includes('CAMPS')) {
      throw new Error(`Camps label not updated: ${playState.campsLabel}`);
    }
    if (!playState.islandTag?.includes('1')) throw new Error(`Island tag wrong: ${playState.islandTag}`);
    if (!playState.debugText?.includes('DEBUG')) throw new Error('Debug overlay did not populate');

    // Direct-load Islands 2-6 from a fresh title screen each time.
    const expectedBosses = {
      2: 'MARINE CAPTAIN',
      3: 'FISHMAN CAPTAIN',
      4: 'MARINE VICE ADMIRAL',
      5: 'STORM CAPTAIN',
      6: 'TIDAL EMPEROR',
    };
    for (const island of [2, 3, 4, 5, 6]) {
      await cdp.send('Page.navigate', { url: `http://${HOST}:${HTTP_PORT}/?debug=1` }, sessionId);
      await waitFor(
        `document.querySelector('.hud')?.dataset.screen === 'TITLE' && document.querySelector('[data-title-overlay]')?.classList.contains('visible')`,
        15000,
        `title screen for island ${island}`,
      );
      await evaluate(`document.querySelector('[data-play="${island}"]').click(); true`);
      await waitFor(`document.querySelector('.hud')?.dataset.screen === 'PLAYING'`, 15000, `Island ${island} gameplay`);
      await new Promise((r) => setTimeout(r, 900));
      const state = await evaluate(`(() => ({
        screen: document.querySelector('.hud')?.dataset.screen ?? null,
        islandTag: document.querySelector('[data-island-tag]')?.textContent ?? null,
        campsLabel: document.querySelector('[data-stage-label]')?.textContent ?? null,
        objective: document.querySelector('[data-objective]')?.textContent ?? null,
        waterVisible: document.querySelector('[data-water-prompt]')?.classList.contains('visible') ?? null,
        voyageActive: !!document.querySelector('.voyage-overlay.active'),
      }))()`);
      log(`island${island}`, JSON.stringify(state));
      if (state.screen !== 'PLAYING') throw new Error(`Island ${island} did not reach PLAYING`);
      if (state.voyageActive) throw new Error(`Island ${island}: voyage overlay still active`);
      if (!state.islandTag?.includes(String(island))) throw new Error(`Island ${island}: wrong island tag ${state.islandTag}`);
      if (!state.campsLabel?.includes('0 / 8')) throw new Error(`Island ${island}: camps not 0 / 8: ${state.campsLabel}`);
      if (!state.objective?.includes(expectedBosses[island])) {
        throw new Error(`Island ${island}: expected boss ${expectedBosses[island]} in objective: ${state.objective}`);
      }
      if (state.waterVisible) throw new Error(`Island ${island}: spawned in water hazard`);
    }

    // Mobile touch layout fit on Island 6 (still PLAYING), then touch Armament toggle.
    for (const [w, h] of [[390, 844], [320, 568], [640, 360]]) {
      await cdp.send(
        'Emulation.setDeviceMetricsOverride',
        { width: w, height: h, deviceScaleFactor: 2, mobile: w < 600 },
        sessionId,
      );
      await new Promise((r) => setTimeout(r, 250));
      await evaluate(`(() => {
        const root = document.querySelector('.touch-controls');
        if (root && !root.classList.contains('visible')) document.querySelector('[data-touch-btn]')?.click();
        return true;
      })()`);
      await new Promise((r) => setTimeout(r, 150));
      const layout = await evaluate(`(() => {
        const vw = window.innerWidth, vh = window.innerHeight;
        const rect = (sel) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
        };
        const inside = (r) => !!r && r.w > 0 && r.h > 0 && r.l >= -0.5 && r.t >= -0.5 && r.r <= vw + 0.5 && r.b <= vh + 0.5;
        const overlap = (a, b) => !!a && !!b && a.l < b.r - 0.5 && a.r > b.l + 0.5 && a.t < b.b - 0.5 && a.b > b.t + 0.5;
        const stick = rect('.touch-stick');
        const actions = rect('.touch-actions');
        const gears = rect('.touch-gears');
        const arm = rect('[data-act="armament"]');
        const btns = Array.from(document.querySelectorAll('.touch-actions .t-btn')).map((el) => el.getBoundingClientRect());
        let btnOverlap = false;
        for (let i = 0; i < btns.length; i++) {
          for (let j = i + 1; j < btns.length; j++) {
            const a = btns[i], b = btns[j];
            if (a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5) btnOverlap = true;
          }
        }
        return {
          vw, vh,
          visible: !!document.querySelector('.touch-controls.visible'),
          stick, actions, gears, arm,
          stickIn: inside(stick), actionsIn: inside(actions), gearsIn: inside(gears), armIn: inside(arm),
          stickHitsActions: overlap(stick, actions),
          stickHitsGears: overlap(stick, gears),
          gearsHitsActions: overlap(gears, actions),
          btnOverlap,
          armText: document.querySelector('[data-act="armament"]')?.textContent ?? null,
          armCount: document.querySelectorAll('[data-act="armament"]').length,
        };
      })()`);
      log(`layout-${w}x${h}`, JSON.stringify(layout));
      if (
        !layout.visible ||
        !layout.stickIn ||
        !layout.actionsIn ||
        !layout.gearsIn ||
        !layout.armIn ||
        layout.stickHitsActions ||
        layout.stickHitsGears ||
        layout.gearsHitsActions ||
        layout.btnOverlap ||
        layout.armText !== 'ARM' ||
        layout.armCount !== 1
      ) {
        throw new Error(`Mobile layout does not fit at ${w}x${h}: ${JSON.stringify(layout)}`);
      }
    }

    const pressArmament = `(() => {
      const b = document.querySelector('[data-act="armament"]');
      b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      return true;
    })()`;
    await evaluate(pressArmament);
    await waitFor(
      `document.querySelector('[data-arm]')?.textContent === 'ARMAMENT ON' && document.querySelector('[data-act="armament"]')?.classList.contains('active')`,
      5000,
      'touch Armament ON',
    );
    log('touch-armament', 'ON (HUD tag + button active state)');
    await evaluate(pressArmament);
    await waitFor(
      `document.querySelector('[data-arm]')?.textContent === 'ARMAMENT OFF' && !document.querySelector('[data-act="armament"]')?.classList.contains('active')`,
      5000,
      'touch Armament OFF',
    );
    log('touch-armament', 'OFF');

    if (errors.length) {
      throw new Error(`Console errors detected:\n- ${errors.join('\n- ')}`);
    }

    log('result', 'PASS — boot, title, HUD, cold-open voyage, Islands 1-6 load, mobile touch layout, touch Armament toggle, zero console errors');
    exitCode = 0;
  } catch (err) {
    console.error(`[smoke] FAIL: ${err instanceof Error ? err.message : String(err)}`);
    if (errors.length) console.error(`[smoke] collected errors:\n- ${errors.join('\n- ')}`);
  } finally {
    if (cdp) {
      try {
        await cdp.send('Browser.close');
      } catch {
        // ignore
      }
      cdp.close();
    }
    try {
      browser.kill();
    } catch {
      // ignore
    }
    await new Promise((resolve) => server.close(resolve));
    try {
      fs.rmSync(profileDir, { recursive: true, force: true });
    } catch {
      // ignore locked files on Windows
    }
    process.exit(exitCode);
  }
}

main().catch((err) => {
  console.error(`[smoke] FAIL: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
