// Browser performance benchmark. Starts the Vite dev server with ?debug=1 so
// test hooks (quality switching, GPU info) are available.
//
// Usage: npm run test:perf
// Options:
//   --mode=gpu|software     Browser graphics mode (default: gpu)
//   --profiles=desktop,phone Profiles to run (default: both)
//   --qualities=high,medium,low Quality levels to compare (default: all three)
//   --out=test-artifacts/perf-results.json
//
// The "phone" profile is an emulated slow phone: 390x844 viewport, DPR 3,
// touch/mobile layout and 4x CPU slowdown. It is not a physical phone.
// No extra npm dependencies are required (Node 22+ built-in WebSocket/fetch).

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ARTIFACTS = path.join(ROOT, 'test-artifacts');
const HOST = '127.0.0.1';
const DEV_PORT = 5180;
const DEBUG_PORT = 9335;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (step, msg) => console.log(`[perf] ${step}: ${msg}`);

function argValue(name, fallback) {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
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
    await sleep(200);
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
  if (typeof WebSocket === 'undefined') {
    throw new Error('Node 22+ (built-in WebSocket) is required');
  }
  const mode = argValue('mode', 'gpu');
  const profileNames = argValue('profiles', 'desktop,phone').split(',').map((s) => s.trim()).filter(Boolean);
  const qualities = argValue('qualities', 'high,medium,low').split(',').map((s) => s.trim()).filter(Boolean);
  const outFile = path.resolve(ROOT, argValue('out', 'test-artifacts/perf-results.json'));
  const browserPath = findBrowser();
  if (!browserPath) throw new Error('No Chromium-based browser found. Set BROWSER_PATH.');

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const vite = await createServer({
    root: ROOT,
    configFile: path.join(ROOT, 'vite.config.ts'),
    logLevel: 'error',
    optimizeDeps: { include: ['three'] },
    server: { host: HOST, port: DEV_PORT, strictPort: true },
  });
  await vite.listen();
  const BASE = `http://${HOST}:${DEV_PORT}`;
  log('server', `vite dev server at ${BASE} (mode=${mode})`);

  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'luffy-perf-'));
  const gpuFlags =
    mode === 'software'
      ? ['--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
      : ['--enable-gpu', '--ignore-gpu-blocklist', ...(os.platform() === 'win32' ? ['--use-angle=d3d11'] : [])];
  const browser = spawn(
    browserPath,
    [
      '--headless=new',
      ...gpuFlags,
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
  const output = {
    date: new Date().toISOString(),
    mode,
    browser: path.basename(browserPath),
    profiles: {},
    errors,
  };
  let exitCode = 1;

  try {
    const wsUrl = await waitForDebugger(DEBUG_PORT, 15000);
    cdp = new CDP(wsUrl);
    await cdp.ready;

    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    cdp.on(
      'Runtime.exceptionThrown',
      (p) => {
        const d = p.exceptionDetails;
        errors.push(`exception: ${d?.exception?.description || d?.text || 'Unknown exception'}`);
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
        if (p.entry?.level === 'error') errors.push(`log.error: ${p.entry.text} ${p.entry.url ?? ''}`.trim());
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
        throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'evaluate failed');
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
          // page reloading
        }
        await sleep(150);
      }
      throw new Error(`Timed out waiting for ${label} (last=${JSON.stringify(last)})`);
    };
    const call = async (fn, ...args) =>
      evaluate(`window.__luffyTest.${fn}(...${JSON.stringify(args)})`);
    const READY = `!window.__perfNav && !!window.__luffyTest && document.querySelector('.hud')?.dataset.screen === 'TITLE'`;
    const markOldDocument = async () => {
      try {
        await evaluate('window.__perfNav = 1; true');
      } catch {
        // page may be mid-navigation
      }
    };
    const measure = (ms) =>
      evaluate(`new Promise((resolve) => {
        const start = performance.now();
        let frames = 0;
        let last = start;
        let worst = 0;
        const tick = (now) => {
          frames += 1;
          worst = Math.max(worst, now - last);
          last = now;
          const elapsed = now - start;
          if (elapsed < ${ms}) {
            requestAnimationFrame(tick);
            return;
          }
          const s = window.__luffyTest.getState();
          const q = window.__luffyTest.getQualityState();
          resolve({
            frames,
            durationMs: Math.round(elapsed),
            fps: +(frames * 1000 / elapsed).toFixed(1),
            worstFrameMs: +worst.toFixed(1),
            gameFps: +(s.fps ?? 0).toFixed(1),
            renderCalls: s.render?.calls ?? 0,
            triangles: s.render?.triangles ?? 0,
            memory: s.memory ?? null,
            quality: q,
          });
        };
        requestAnimationFrame(tick);
      })`);

    const profileDefs = {
      desktop: {
        label: 'desktop',
        viewport: { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false },
        cpuThrottleRate: 1,
      },
      phone: {
        label: 'phone_emulated',
        viewport: { width: 390, height: 844, deviceScaleFactor: 3, mobile: true },
        cpuThrottleRate: 4,
      },
    };

    for (const profileName of profileNames) {
      const profile = profileDefs[profileName];
      if (!profile) throw new Error(`Unknown profile: ${profileName}`);
      await cdp.send('Emulation.setDeviceMetricsOverride', profile.viewport, sessionId);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpuThrottleRate }, sessionId);
      await markOldDocument();
      await cdp.send('Page.navigate', { url: `${BASE}/?debug=1` }, sessionId);
      await waitFor(READY, 20000, `${profileName} title`);
      await evaluate('localStorage.clear(); true');
      await markOldDocument();
      await cdp.send('Page.reload', {}, sessionId);
      await waitFor(READY, 20000, `${profileName} reload`);
      const gpu = await call('getGpuInfo');
      const isHardware = !/swiftshader|llvmpipe|software/i.test(gpu.renderer);
      log(
        'gpu',
        `${profileName}: ${gpu.vendor} / ${gpu.renderer} (${isHardware ? 'hardware' : 'software'})`,
      );
      const profileResult = {
        label: profile.label,
        viewport: profile.viewport,
        cpuThrottleRate: profile.cpuThrottleRate,
        gpu,
        hardwareGpu: isHardware,
        qualities: {},
      };
      output.profiles[profileName] = profileResult;

      for (const quality of qualities) {
        const before = await call('setQuality', quality);
        // Scene 1: Island 1 calm gameplay with camps present (full scene).
        await call('startIsland', 1);
        await call('setSeed', 12345);
        // Warm-up lets shader recompiles finish before the timed sample.
        await sleep(2000);
        const island1 = await measure(2200);
        // Scene 2: Island 6 final boss fight (heaviest scene and effects).
        await call('startIsland', 6);
        await call('setSeed', 12345);
        await sleep(350);
        const info = await call('getIslandInfo');
        for (const c of info.camps) await call('killAllInCamp', c.id);
        await call('teleportPlayer', info.bossArena.center.x, info.bossArena.center.z);
        await waitFor(
          `window.__luffyTest.getState().bossFightStarted === true`,
          4000,
          `${profileName} ${quality} boss`,
        );
        await sleep(1500);
        const island6Boss = await measure(2200);
        profileResult.qualities[quality] = {
          qualityState: before,
          island1_idle: island1,
          island6_boss: island6Boss,
        };
        log(
          profileName,
          `${quality}: island1 ${island1.fps} fps, island6-boss ${island6Boss.fps} fps, ` +
            `pixelRatio ${island6Boss.quality.pixelRatio}, shadows ${island6Boss.quality.shadowEnabled}, ` +
            `particles x${island6Boss.quality.particleScale}`,
        );
      }
    }

    exitCode = errors.length === 0 ? 0 : 1;
    log('errors', `${errors.length} console errors`);
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
    console.error(`[perf] FATAL: ${err instanceof Error ? err.stack || err.message : String(err)}`);
    exitCode = 1;
  } finally {
    fs.writeFileSync(outFile, JSON.stringify(output, null, 2));
    log('output', outFile);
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
    try {
      await vite.close();
    } catch {
      // ignore
    }
    try {
      fs.rmSync(profileDir, { recursive: true, force: true });
    } catch {
      // ignore locked files on Windows
    }
    process.exit(exitCode);
  }
}

main().catch((err) => {
  console.error(`[perf] FATAL: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
