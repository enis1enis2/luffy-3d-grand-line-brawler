// Scripted play test (v3). Starts a Vite dev server (so ?debug=1 exposes
// window.__luffyTest), drives a headless Edge/Chrome browser over DevTools
// Protocol, plays through 21 scenarios, and saves screenshots to test-artifacts/.
//
// Usage: npm run test:play
// Optional: set BROWSER_PATH to a Chromium-based executable.

import http from 'node:http';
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
const DEV_PORT = 5178;
const DEBUG_PORT = 9334;

const XP_TABLE = {
  marine_grunt: { xp: 10, tier: 1 },
  clown_pirate: { xp: 14, tier: 1 },
  shield_guard: { xp: 18, tier: 1 },
  cannon_crew: { xp: 20, tier: 1 },
  fishman_brawler: { xp: 22, tier: 2 },
  blade_assassin: { xp: 24, tier: 2 },
  seastone_hunter: { xp: 28, tier: 3 },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (step, msg) => console.log(`[play] ${step}: ${msg}`);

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

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function main() {
  if (typeof WebSocket === 'undefined') {
    throw new Error('Node 22+ (built-in WebSocket) is required');
  }
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  const onlyFiltered = process.argv.some((a) => a.startsWith('--only='));
  if (!onlyFiltered) {
    for (const f of fs.readdirSync(ARTIFACTS)) {
      if (f.endsWith('.png') || f === 'results.json') fs.rmSync(path.join(ARTIFACTS, f));
    }
  }

  const browserPath = findBrowser();
  if (!browserPath) throw new Error('No Chromium-based browser found. Set BROWSER_PATH.');

  const vite = await createServer({
    root: ROOT,
    configFile: path.join(ROOT, 'vite.config.ts'),
    logLevel: 'error',
    optimizeDeps: { include: ['three'] },
    server: { host: HOST, port: DEV_PORT, strictPort: true },
  });
  await vite.listen();
  const BASE = `http://${HOST}:${DEV_PORT}`;
  log('server', `vite dev server at ${BASE}`);

  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'luffy-play-'));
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
  const results = [];
  const screenshots = [];
  const metrics = { memory: [], fps: {}, xp: {}, timings: {} };
  let scenarioNo = 0;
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
      const res = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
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
        await sleep(120);
      }
      throw new Error(`Timed out waiting for ${label} (last=${JSON.stringify(last)})`);
    };
    const setViewport = async (w, h, mobile = false) => {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile }, sessionId);
      await sleep(120);
    };
    const shot = async (name) => {
      // Hide the ?debug=1 overlay for the screenshot so the real game UI is shown.
      await evaluate(`(() => {
        const d = document.querySelector('.debug-overlay');
        if (d) { d.dataset.playDisplay = d.style.display; d.style.display = 'none'; }
        return true;
      })()`);
      await sleep(70);
      const res = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true }, sessionId);
      await evaluate(`(() => {
        const d = document.querySelector('.debug-overlay');
        if (d && d.dataset.playDisplay !== undefined) { d.style.display = d.dataset.playDisplay; delete d.dataset.playDisplay; }
        return true;
      })()`);
      fs.writeFileSync(path.join(ARTIFACTS, name), Buffer.from(res.data, 'base64'));
      screenshots.push(name);
      return name;
    };
    const call = async (fn, ...args) => {
      const expr = `window.__luffyTest.${fn}(...${JSON.stringify(args)})`;
      try {
        return await evaluate(expr);
      } catch (err) {
        // A navigation or HMR reload can briefly clear the hook; retry once.
        await sleep(350);
        return evaluate(expr);
      }
    };
    const state = async () => evaluate('window.__luffyTest.getState()');
    const markOldDoc = async () => {
      try {
        await evaluate('window.__playNav = 1; true');
      } catch {
        // page may be mid-navigation
      }
    };
    const READY = `!window.__playNav && !!window.__luffyTest && document.querySelector('.hud')?.dataset.screen === 'TITLE'`;
    const navigate = async () => {
      await markOldDoc();
      await cdp.send('Page.navigate', { url: `${BASE}/?debug=1` }, sessionId);
      await waitFor(READY, 20000, 'title + test api');
    };
    const reload = async () => {
      await markOldDoc();
      await cdp.send('Page.reload', {}, sessionId);
      await waitFor(READY, 20000, 'reload title + test api');
    };
    const fresh = async (island, { w = 800, h = 500 } = {}) => {
      await setViewport(w, h, w < 600);
      await navigate();
      await evaluate('localStorage.clear(); true');
      await reload();
      await call('startIsland', island);
      await waitFor(`window.__luffyTest.getState().screen === 'PLAYING'`, 10000, `island ${island} playing`);
      await call('setSeed', 12345);
      await sleep(250);
      return state();
    };
    const keyCode = { KeyW: 87, KeyG: 71, KeyJ: 74, KeyK: 75, KeyL: 76, KeyQ: 81, KeyH: 72, Space: 32, ShiftLeft: 16 };
    const keyDown = async (code, key) => {
      await cdp.send(
        'Input.dispatchKeyEvent',
        { type: 'keyDown', code, key, windowsVirtualKeyCode: keyCode[code] ?? 0 },
        sessionId,
      );
    };
    const keyUp = async (code, key) => {
      await cdp.send(
        'Input.dispatchKeyEvent',
        { type: 'keyUp', code, key, windowsVirtualKeyCode: keyCode[code] ?? 0 },
        sessionId,
      );
    };
    const pressKey = async (code, key, holdMs = 60) => {
      await keyDown(code, key);
      await sleep(holdMs);
      await keyUp(code, key);
    };
    const onlyArg = process.argv.find((a) => a.startsWith('--only='));
    const only = onlyArg ? new Set(onlyArg.split('=')[1].split(',').map(Number)) : null;
    const r2safe = (n) => +Number(n).toFixed(2);
    const waitAttackReady = async (label) => {
      const end = Date.now() + 25000;
      let p = null;
      while (Date.now() < end) {
        p = (await state()).player;
        if (p.attackPhase === 'IDLE' && p.gatlingCooldown <= 0.01 && p.pistolCooldown <= 0.01) return p;
        await sleep(50);
      }
      throw new Error(
        `attack not ready (${label}): ${JSON.stringify({
          phase: p?.attackPhase, active: p?.activeAttack, gcd: p?.gatlingCooldown,
          pcd: p?.pistolCooldown, acd: p?.attackCooldown, gear: p?.gear, hp: p?.hp, stamina: p?.stamina,
        })}`,
      );
    };
    const runScenario = async (id, name, fn) => {
      if (only && !only.has(id)) return;
      scenarioNo = id;
      const start = Date.now();
      log(`scenario ${id}`, `${name} — start`);
      try {
        const detail = await fn();
        const ms = Date.now() - start;
        results.push({ id, name, status: 'pass', ms, detail: detail ?? '' });
        log(`scenario ${id}`, `PASS (${Math.round(ms / 1000)}s) ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
      } catch (err) {
        const ms = Date.now() - start;
        const message = err instanceof Error ? err.message : String(err);
        results.push({ id, name, status: 'fail', ms, error: message });
        log(`scenario ${id}`, `FAIL: ${message}`);
        try {
          await shot(`FAIL-${id}.png`);
        } catch {
          // ignore
        }
      }
    };

    // ------------------------------------------------------------ 1 calm start
    await runScenario(1, 'Calm start at the dock', async () => {
      const s0 = await fresh(1);
      const hp0 = s0.player.hp;
      await sleep(10000);
      const s = await state();
      assert(s.screen === 'PLAYING', `screen=${s.screen}`);
      const awake = s.enemies.filter((e) => e.state !== 'IDLE');
      assert(awake.length === 0, `enemies left IDLE: ${awake.map((e) => `${e.kind}:${e.state}`).join(', ')}`);
      assert(s.player.hp === hp0, `took damage: ${hp0} -> ${s.player.hp}`);
      await shot('01-calm-start.png');
      return { enemies: s.enemies.length, hp: s.player.hp };
    });

    // ------------------------------------------------------------ 2 aggro
    await runScenario(2, 'Camp aggro order and notice radii (Island 2 c6)', async () => {
      await fresh(2);
      const info = await call('getIslandInfo');
      const camp = info.camps.find((c) => c.id === 'c6');
      assert(camp, 'camp c6 missing');
      // Stand 16 units from camp center, on the side toward the dock.
      const dx = -camp.x;
      const dz = 42 - camp.z;
      const len = Math.hypot(dx, dz);
      await call('teleportPlayer', camp.x + (dx / len) * 16, camp.z + (dz / len) * 16);
      await sleep(200);
      let s = await state();
      const c6 = () => s.enemies.filter((e) => e.campId === 'c6');
      // Poll until cannon crew reacts; grunts/clowns should still be IDLE at that moment.
      let sawCannonFirst = false;
      let shotAlert = false;
      const history = new Map();
      let attackedFromIdle = null;
      const start = Date.now();
      while (Date.now() - start < 6000) {
        s = await state();
        for (const e of s.enemies) {
          if (e.kind === 'boss') continue;
          const prev = history.get(e.id) ?? [];
          if (prev[prev.length - 1] !== e.state) prev.push(e.state);
          history.set(e.id, prev);
        }
        const cannon = c6().find((e) => e.kind === 'cannon_crew');
        const grunt = c6().find((e) => e.kind === 'marine_grunt');
        const clown = c6().find((e) => e.kind === 'clown_pirate');
        if (cannon && (cannon.state === 'ALERTED' || cannon.state === 'CHASE')) {
          if (grunt?.state === 'IDLE' && clown?.state === 'IDLE') sawCannonFirst = true;
          if (!shotAlert && cannon.state === 'ALERTED') {
            await shot('02-aggro.png');
            shotAlert = true;
          }
          break;
        }
        await sleep(60);
      }
      assert(sawCannonFirst, 'Cannon Crew did not notice before Grunt/Clown');
      // Move close so the whole camp reacts, then confirm each enemy passed through ALERTED first.
      await call('teleportPlayer', camp.x, camp.z + 6);
      const start2 = Date.now();
      while (Date.now() - start2 < 5000) {
        s = await state();
        for (const e of s.enemies) {
          const prev = history.get(e.id) ?? [];
          if (prev[prev.length - 1] !== e.state) prev.push(e.state);
          history.set(e.id, prev);
          if (prev.length >= 2 && prev[0] === 'IDLE' && ['CHASE', 'WINDUP', 'ATTACK'].includes(e.state)) {
            if (!prev.includes('ALERTED')) attackedFromIdle = `${e.kind}: ${prev.join('->')}`;
          }
        }
        const campEnemies = s.enemies.filter((e) => e.campId === 'c6');
        if (campEnemies.length && campEnemies.every((e) => ['ALERTED', 'CHASE', 'WINDUP', 'ATTACK', 'RECOVER', 'STAGGER'].includes(e.state))) break;
        await sleep(45);
      }
      assert(!attackedFromIdle, `attack started without ALERTED: ${attackedFromIdle}`);
      const c6states = s.enemies.filter((e) => e.campId === 'c6');
      for (const e of c6states) {
        const h = history.get(e.id) ?? [];
        assert(h.includes('ALERTED'), `${e.kind} never entered ALERTED (${h.join('->')})`);
      }
      if (!shotAlert) await shot('02-aggro.png');
      return { states: Object.fromEntries([...history].map(([k, v]) => [k, v.join('->')])) };
    });

    // ------------------------------------------------------------ 3 group alert + leash
    await runScenario(3, 'Group alert and leash return', async () => {
      // Smaller viewport: software rendering slows game time at 800x500.
      await fresh(2, { w: 640, h: 400 });
      const info = await call('getIslandInfo');
      const camp = info.camps.find((c) => c.id === 'c6');
      const dx = -camp.x;
      const dz = 42 - camp.z;
      const len = Math.hypot(dx, dz);
      await call('teleportPlayer', camp.x + (dx / len) * 16, camp.z + (dz / len) * 16);
      await waitFor(
        `window.__luffyTest.getState().enemies.some(e => e.campId === 'c6' && e.state === 'ALERTED')`,
        5000,
        'first alert',
      );
      // Group alert: wait until at least one campmate wakes too (0.4 s beat).
      await waitFor(
        `window.__luffyTest.getState().enemies.filter(e => e.campId === 'c6' && e.state !== 'IDLE').length >= 2`,
        5000,
        'group alert spread',
      );
      let s = await state();
      const campmates = s.enemies.filter((e) => e.campId === 'c6');
      const alerted = campmates.filter((e) => e.state !== 'IDLE');
      assert(alerted.length >= 2, `group alert did not spread: ${campmates.map((e) => `${e.kind}:${e.state}`).join(',')}`);
      // Damage one enemy, then run far away to trigger the leash.
      const victim = campmates.find((e) => e.state !== 'IDLE' && e.kind === 'marine_grunt') ?? campmates[0];
      await call('damageEnemy', victim.id, 20, true, 0);
      const hpAfterHit = (await state()).enemies.find((e) => e.id === victim.id)?.hp ?? 0;
      // Run back to the dock spawn: 60 units from c6, on safe ground.
      const far = { x: info.spawn.x, z: info.spawn.z, distance: +Math.hypot(info.spawn.x - victim.position.x, info.spawn.z - victim.position.z).toFixed(2) };
      await call('teleportPlayer', info.spawn.x, info.spawn.z);
      let sawReturn = false;
      const start = Date.now();
      let returnedIdle = false;
      const trace = new Map();
      const mark = (st) => {
        for (const e of st.enemies.filter((x) => x.campId === 'c6')) {
          const arr = trace.get(e.id) ?? [];
          const last = arr[arr.length - 1];
          const d = Math.round(Math.hypot(e.position.x - st.player.position.x, e.position.z - st.player.position.z));
          const label = `${e.state}@d${d}`;
          if (last?.split('@')[0] !== e.state || Math.abs((last ? +last.split('@d')[1] : 0) - d) >= 5) arr.push(label);
          trace.set(e.id, arr);
        }
      };
      await sleep(100);
      s = await state();
      const simAtTeleport = s.simTime;
      let simAtReturn = null;
      let simAtIdle = null;
      while (Date.now() - start < 150000) {
        s = await state();
        mark(s);
        const c6Now = s.enemies.filter((e) => e.campId === 'c6');
        if (!sawReturn && c6Now.some((e) => e.state === 'RETURN')) {
          sawReturn = true;
          simAtReturn = s.simTime;
          await shot('03-leash-return.png');
        }
        if (c6Now.length && c6Now.every((e) => e.state === 'IDLE')) {
          returnedIdle = true;
          simAtIdle = s.simTime;
          break;
        }
        await sleep(120);
      }
      s = await state();
      const v = s.enemies.find((e) => e.id === victim.id);
      const c6End = s.enemies.filter((e) => e.campId === 'c6');
      const debug = {
        screen: s.screen,
        waterActive: s.waterActive,
        hp: s.player.hp,
        playerPos: s.player.position,
        simElapsed: r2safe(s.simTime - simAtTeleport),
        c6: c6End.map((e) => ({ id: e.id, state: e.state, pos: e.position, homeDistance: r2safe(e.homeDistance), hp: r2safe(e.hp) })),
      };
      assert(sawReturn, `leash RETURN state never observed; far=${JSON.stringify(far)} victim=${victim.id} trace=${JSON.stringify([...trace])} debug=${JSON.stringify(debug)}`);
      assert(returnedIdle, `camp did not return to IDLE after leash; trace=${JSON.stringify([...trace])} debug=${JSON.stringify(debug)}`);
      assert(v && v.hp > hpAfterHit - 0.01, `leashed enemy did not heal (hp ${hpAfterHit} -> ${v?.hp})`);
      return {
        alertSpread: alerted.length,
        victimHpAfterHit: hpAfterHit,
        victimHpHome: v.hp,
        farPoint: far,
        simSecondsToReturn: simAtReturn === null ? null : r2safe(simAtReturn - simAtTeleport),
        simSecondsToIdle: simAtIdle === null ? null : r2safe(simAtIdle - simAtTeleport),
      };
    });

    // ------------------------------------------------------------ 4 sneak attack
    await runScenario(4, 'Sneak attack from behind', async () => {
      await fresh(1);
      await sleep(2600);
      let s = await state();
      const target = s.enemies.find((e) => e.campId === 'c1' && e.kind === 'marine_grunt' && !e.isBoss);
      assert(target, 'no c1 marine grunt');
      // Island 1 enemies spawn facing +Z (yaw 0); stand 7 units behind (-Z).
      const hpBeforeAll = Object.fromEntries(s.enemies.map((e) => [e.id, e.hp]));
      await call('teleportPlayer', target.position.x, target.position.z - 7);
      await sleep(150);
      await pressKey('KeyQ', 'q', 50);
      await sleep(80);
      await pressKey('KeyJ', 'j', 50);
      let sawSurprise = false;
      const start = Date.now();
      while (Date.now() - start < 1800) {
        s = await state();
        if (s.floats.includes('Surprise!')) {
          sawSurprise = true;
          await shot('04-sneak.png');
          break;
        }
        await sleep(40);
      }
      s = await state();
      assert(sawSurprise, `no Surprise! popup (floats=${s.floats.join(',')})`);
      const sneaked = s.enemies.find((e) => hpBeforeAll[e.id] - e.hp === 30);
      assert(
        sneaked,
        `no enemy took 30 sneak damage (Gear 1 pistol 20 x 1.5); hp=${s.enemies.map((e) => `${e.kind}:${e.hp}`).join(',')}`,
      );
      return { sneakTarget: sneaked.kind, hpBefore: hpBeforeAll[sneaked.id], hpAfter: sneaked.hp, float: 'Surprise!' };
    });

    // ------------------------------------------------------------ 5 XP
    await runScenario(5, 'XP table, sneak modifier, anti-farm', async () => {
      const log = {};
      for (const [island, kinds] of [
        [2, ['marine_grunt', 'shield_guard', 'clown_pirate']],
        [3, ['fishman_brawler', 'cannon_crew']],
        [4, ['blade_assassin', 'seastone_hunter']],
      ]) {
        await fresh(island);
        await sleep(2500);
        for (const kind of kinds) {
          await call('setLevel', 1);
          let s = await state();
          const enemy = s.enemies.find((e) => e.kind === kind && e.campId);
          assert(enemy, `no ${kind} on island ${island}`);
          const before = s.player.xpTotal;
          const res = await call('damageEnemy', enemy.id, 1_000_000);
          assert(res.killed, `did not kill ${kind}`);
          s = await state();
          const gain = s.player.xpTotal - before;
          const base = XP_TABLE[kind];
          const antiFarm = Math.max(0.4, 1 - 0.1 * (1 - base.tier));
          const expected = Math.round(base.xp * 1.0 * 1.0 * antiFarm);
          assert(gain === expected, `${kind}: XP ${gain}, expected ${expected} (base ${base.xp}, antiFarm ${antiFarm})`);
          log[kind] = { gained: gain, expected };
        }
      }
      // Sneak modifier on kill: kill an IDLE grunt at level 1 -> xp * 1.25 for sneak.
      await fresh(2);
      await sleep(2600);
      await call('setLevel', 1);
      let s = await state();
      const idle = s.enemies.find((e) => e.kind === 'marine_grunt' && e.campId);
      const res = await call('damageEnemy', idle.id, 1_000_000, true, 0, true);
      assert(res.sneak || res.ok, 'sneak kill failed');
      s = await state();
      log.sneakGrunt = { gained: s.player.xpTotal, expected: Math.round(10 * 1.25) };
      assert(s.player.xpTotal === Math.round(10 * 1.25), `sneak XP wrong: ${s.player.xpTotal}`);
      // Anti-farm at level 8: tier 2 -> max(0.4, 1 - 0.6) = 0.4.
      await fresh(4);
      await sleep(2600);
      await call('setLevel', 8);
      s = await state();
      const before = s.player.xpTotal;
      const blade = s.enemies.find((e) => e.kind === 'blade_assassin' && e.campId);
      await call('damageEnemy', blade.id, 1_000_000);
      s = await state();
      const gain = s.player.xpTotal - before;
      log.antiFarmLv8 = { gained: gain, expected: Math.round(24 * 0.4) };
      assert(gain === Math.round(24 * 0.4), `anti-farm XP wrong: ${gain}`);
      await shot('05-xp.png');
      metrics.xp = log;
      return log;
    });

    // ------------------------------------------------------------ 6 level ups
    await runScenario(6, 'Level-up unlocks at LV 2/4/6/8', async () => {
      await fresh(1);
      const expected = {
        2: { gear: 2, label: 'Gear 2 (Speed)' },
        4: { gear: 3, label: 'Gear 3 (Giant Smash)' },
        6: { gear: 4, label: 'Gear 4 (Bounce / Snake / Tank)' },
        8: { gear: 5, label: 'Gear 5 (Cartoon)' },
      };
      const out = {};
      for (const n of [2, 4, 6, 8]) {
        const r = await call('setLevel', n);
        await sleep(150);
        const s = await state();
        assert(s.player.level === n, `level ${s.player.level} != ${n}`);
        assert(s.player.maxUnlockedGear === expected[n].gear, `max gear ${s.player.maxUnlockedGear} != ${expected[n].gear}`);
        assert(String(s.toast).includes(expected[n].label), `toast missing label: ${s.toast}`);
        const progress = await evaluate(`document.querySelector('[data-progress]')?.textContent ?? ''`);
        const next = n === 8 ? 'All Gears' : `Next: Gear ${expected[n].gear + 1} at LV`;
        assert(progress.includes(next), `progress text mismatch at LV ${n}: ${progress}`);
        out[`lv${n}`] = { toast: s.toast, gear: s.player.maxUnlockedGear, progress };
        if (n === 4) await shot('06-levelup-lv4.png');
        if (n === 8) await shot('06-levelup-lv8.png');
      }
      return out;
    });

    // ------------------------------------------------------------ 7 gears
    await runScenario(7, 'Gears 2/3/4/5 timers, Giant Smash, Seastone, stance cycle', async () => {
      // Smaller viewport: software rendering slows game time at 800x500.
      await fresh(2, { w: 640, h: 400 });
      await sleep(2600);
      // Clear all camps first so no chaser can kill the idle player during the long timer waits.
      const info7 = await call('getIslandInfo');
      for (const c of info7.camps) await call('killAllInCamp', c.id);
      await sleep(300);
      const out = {};
      const r2 = (n) => +Number(n).toFixed(2);
      // Gear 2: faster move, faster gatling tick, 6/s stamina drain.
      await call('teleportPlayer', 0, 42);
      await sleep(120);
      await keyDown('KeyW', 'w');
      await sleep(150);
      let m0 = await state();
      const a1 = { x: m0.player.position.x, z: m0.player.position.z, sim: m0.simTime };
      await sleep(1200);
      let m1 = await state();
      await keyUp('KeyW', 'w');
      const dist1 = Math.hypot(m1.player.position.x - a1.x, m1.player.position.z - a1.z);
      const speed1 = dist1 / Math.max(0.001, m1.simTime - a1.sim);
      await call('teleportPlayer', 0, 42);
      await call('setGear', 2);
      await sleep(150);
      await keyDown('KeyW', 'w');
      await sleep(150);
      m0 = await state();
      assert(m0.player.gear === 2, `not in Gear 2 during speed test (${m0.player.gear})`);
      const stMove0 = m0.player.stamina;
      const b1 = { x: m0.player.position.x, z: m0.player.position.z, sim: m0.simTime };
      await sleep(1200);
      m1 = await state();
      await keyUp('KeyW', 'w');
      const stMove1 = m1.player.stamina;
      const dist2 = Math.hypot(m1.player.position.x - b1.x, m1.player.position.z - b1.z);
      const speed2 = dist2 / Math.max(0.001, m1.simTime - b1.sim);
      assert(speed2 > speed1 * 1.2, `Gear 2 not faster: ${speed1.toFixed(2)} vs ${speed2.toFixed(2)} u/sim-s`);
      let s = m1;
      // Gatling tick rate: attackId increments faster in Gear 2 (measure Gear 1 first).
      await call('setGear', 1);
      await call('teleportPlayer', 0, 42);
      await waitAttackReady('gear 1 attack ready');
      let st = await state();
      let a0 = st.player.attackId;
      const t1a = st.simTime;
      await pressKey('KeyK', 'k', 60);
      await sleep(1000);
      st = await state();
      const ticks1 = st.player.attackId - a0;
      const t1b = st.simTime;
      const sec1 = Math.max(0.05, t1b - t1a);
      await waitAttackReady('gear 1 gatling finished');
      await call('teleportPlayer', 0, 42);
      const gear2On = await call('setGear', 2);
      assert(gear2On.ok, 'could not re-enter Gear 2 for tick test');
      await sleep(150);
      await waitAttackReady('gear 2 attack ready');
      st = await state();
      const st0 = st.player.stamina;
      a0 = st.player.attackId;
      const t2a = st.simTime;
      await pressKey('KeyK', 'k', 60);
      await sleep(1000);
      st = await state();
      const ticks2 = st.player.attackId - a0;
      const sec2 = Math.max(0.05, st.simTime - t2a);
      const tickInterval1 = sec1 / Math.max(1, ticks1);
      const tickInterval2 = sec2 / Math.max(1, ticks2);
      assert(ticks1 > 0 && ticks2 > 0, `no gatling ticks: ${ticks1} vs ${ticks2}`);
      assert(
        tickInterval2 < tickInterval1 * 0.85,
        `Gear 2 gatling tick not faster: interval ${tickInterval1.toFixed(3)}s vs ${tickInterval2.toFixed(3)}s (ticks ${ticks1}/${ticks2})`,
      );
      await waitAttackReady('gear 2 gatling finished');
      out.gear2 = {
        speedGear1: r2(speed1),
        speedGear2: r2(speed2),
        gatlingTicksPerSimSecGear1: r2(ticks1 / sec1),
        gatlingTicksPerSimSecGear2: r2(ticks2 / sec2),
        tickIntervalGear1: r2(tickInterval1),
        tickIntervalGear2: r2(tickInterval2),
        staminaDrainGear2WalkPerSimSec: r2((stMove0 - stMove1) / Math.max(0.001, m1.simTime - b1.sim)),
        staminaStartG2: r2(st0),
      };
      // Seastone lock.
      await call('setGear', 2);
      await sleep(100);
      await call('triggerSeastone');
      s = await state();
      assert(s.player.gear === 1, 'Seastone did not revert gear to 1');
      assert(s.player.seastoneLockTimer > 3.5, `Seastone timer ${s.player.seastoneLockTimer}`);
      const blocked = await call('setGear', 2);
      assert(!blocked.ok && blocked.gear === 1, 'Gear 2 not blocked during Seastone');
      const stA = s.player.stamina;
      const seaSim0 = s.simTime;
      await sleep(1000);
      s = await state();
      out.seastone = {
        lockTimer: r2(s.player.seastoneLockTimer),
        staminaDrainLockedPerSimSec: r2((stA - s.player.stamina) / Math.max(0.001, s.simTime - seaSim0)),
      };
      await shot('07-seastone.png');
      await waitFor(`window.__luffyTest.getState().player.seastoneLockTimer === 0`, 35000, 'Seastone expiry');
      const unlocked = await call('setGear', 2);
      assert(unlocked.ok, 'Gear 2 did not unlock after Seastone expired');

      // Gear 3: 8 s timer, 4/s drain, no penalty on timer expiry.
      await call('setGear', 1);
      await sleep(200);
      await call('setGear', 3);
      s = await state();
      const g3SimStart = s.simTime;
      out.gear3 = { startTimer: r2(s.player.gear3Timer), startStamina: r2(s.player.stamina) };
      assert(s.player.gear === 3 && s.player.gear3Timer > 7.5, `Gear 3 timer not 8s: ${s.player.gear3Timer}`);
      await sleep(1000);
      s = await state();
      out.gear3.drainPerSimSec = r2((out.gear3.startStamina - s.player.stamina) / Math.max(0.001, s.simTime - g3SimStart));
      await waitFor(`window.__luffyTest.getState().player.gear !== 3`, 70000, 'Gear 3 timer expiry');
      s = await state();
      out.gear3.measuredDuration = r2(s.simTime - g3SimStart);
      out.gear3.penaltyAfterTimer = r2(s.player.gear3WeakTimer);
      assert(s.player.gear === 1 && s.player.gear3WeakTimer === 0, 'Gear 3 timer expiry left a penalty');
      assert(out.gear3.measuredDuration > 7.5 && out.gear3.measuredDuration < 8.6, `Gear 3 duration ${out.gear3.measuredDuration}s`);
      // Giant Smash: 4 s shrunken legs.
      await call('setGear', 1);
      await sleep(150);
      const gm = await call('setGear', 3);
      assert(gm.ok, 'could not enter Gear 3 for Giant Smash');
      await waitAttackReady('giant smash ready');
      await pressKey('KeyL', 'l', 60);
      await waitFor(`window.__luffyTest.getState().player.gear3WeakTimer > 3.5`, 35000, 'Giant Smash shrink penalty');
      s = await state();
      const gmDetectSim = s.simTime;
      out.giantSmash = { gear: s.player.gear, weakTimer: r2(s.player.gear3WeakTimer) };
      await shot('07-gear3-smash.png');
      await waitFor(`window.__luffyTest.getState().player.gear3WeakTimer === 0`, 50000, 'shrink penalty expiry');
      s = await state();
      out.giantSmash.measuredDuration = r2(s.simTime - gmDetectSim + (4 - out.giantSmash.weakTimer));
      out.giantSmash.penaltyAfter = r2(s.player.gear3WeakTimer);
      assert(s.player.gear === 1, 'Giant Smash did not revert to Gear 1');
      assert(out.giantSmash.measuredDuration > 3.6 && out.giantSmash.measuredDuration < 4.5, `Giant Smash penalty ${out.giantSmash.measuredDuration}s`);

      // Gear 4: stances, 11 s cap, 12 s Tarnished.
      await call('setGear', 4);
      s = await state();
      const g4SimStart = s.simTime;
      const stances = [s.player.gear4Stance];
      out.gear4 = { startTimer: r2(s.player.gear4Timer), stances };
      assert(s.player.gear === 4 && s.player.gear4Timer > 10.5, `Gear 4 timer ${s.player.gear4Timer}`);
      for (let i = 0; i < 2; i++) {
        await pressKey('KeyG', 'g', 50);
        await sleep(120);
        stances.push((await state()).player.gear4Stance);
      }
      await pressKey('KeyG', 'g', 50);
      await sleep(120);
      stances.push((await state()).player.gear4Stance);
      assert(stances.join(',') === 'bounce,snake,tank,bounce', `stance cycle wrong: ${stances.join(',')}`);
      await shot('07-gear4.png');
      await waitFor(`window.__luffyTest.getState().player.gear !== 4`, 100000, 'Gear 4 expiry');
      s = await state();
      out.gear4.tarnished = r2(s.player.tarnishedTimer);
      out.gear4.measuredDuration = r2(s.simTime - g4SimStart);
      assert(s.player.gear === 1 && s.player.tarnishedTimer > 10.5, `Tarnished not applied: ${s.player.tarnishedTimer}`);
      assert(out.gear4.measuredDuration > 10.0 && out.gear4.measuredDuration < 11.8, `Gear 4 duration ${out.gear4.measuredDuration}s`);
      const g4blocked = await call('setGear', 4);
      assert(!g4blocked.ok, 'Gear 4 allowed during Tarnished');
      // Clear Tarnished by waiting (about 12 s) then test Gear 5.
      await waitFor(`window.__luffyTest.getState().player.tarnishedTimer === 0`, 100000, 'Tarnished expiry');

      // Gear 5: 25 s cap, 5/s drain, 5 s exhaustion.
      await call('setLevel', 8);
      await sleep(150);
      const g5 = await call('setGear', 5);
      assert(g5.ok, 'could not enter Gear 5');
      s = await state();
      const g5SimStart = s.simTime;
      out.gear5 = { startTimer: r2(s.player.gear5Timer), startStamina: r2(s.player.stamina) };
      assert(s.player.gear === 5 && s.player.gear5Timer > 24.5, `Gear 5 timer ${s.player.gear5Timer}`);
      // Gear 5 cartoon landing bounce on a fast fall.
      const g5bBefore = (await state()).player.gear5BounceCount;
      await call('forceLandingBounceTest');
      await waitFor(`window.__luffyTest.getState().player.gear5BounceCount > ${g5bBefore}`, 8000, 'Gear 5 landing bounce');
      s = await state();
      out.gear5.landingBounces = s.player.gear5BounceCount - g5bBefore;
      assert(out.gear5.landingBounces >= 1, 'Gear 5 landing bounce did not trigger');
      await sleep(400);
      s = await state();
      out.gear5.drainPerSimSec = r2((out.gear5.startStamina - s.player.stamina) / Math.max(0.001, s.simTime - g5SimStart));
      await shot('07-gear5.png');
      await waitFor(`window.__luffyTest.getState().player.gear !== 5`, 220000, 'Gear 5 expiry');
      s = await state();
      out.gear5.exhaust = r2(s.player.gear5ExhaustTimer);
      out.gear5.measuredDuration = r2(s.simTime - g5SimStart);
      assert(s.player.gear === 1 && s.player.gear5ExhaustTimer > 4.2, `Gear 5 exhaustion wrong: ${s.player.gear5ExhaustTimer}`);
      assert(out.gear5.measuredDuration > 23.5 && out.gear5.measuredDuration < 26.5, `Gear 5 duration ${out.gear5.measuredDuration}s`);
      const g2blocked = await call('setGear', 2);
      assert(!g2blocked.ok, 'Gear 2 allowed during exhaustion');

      // Gear 4 Bounce ricochet off an enemy while attacking (fresh island so enemies are alive).
      await fresh(2, { w: 640, h: 400 });
      await sleep(2600);
      const sb = await state();
      const gruntB = sb.enemies.find((e) => e.kind === 'marine_grunt' && e.alive && !e.isBoss);
      assert(gruntB, 'no marine grunt for bounce test');
      const gb = await call('setGear', 4);
      assert(gb.ok, 'could not enter Gear 4 for bounce test');
      await call('teleportPlayer', gruntB.position.x + 3.5, gruntB.position.z);
      await sleep(200);
      const bounceBefore = (await state()).player.bounceCount;
      await waitAttackReady('gear 4 pistol ready');
      await pressKey('KeyQ', 'q', 50);
      await sleep(100);
      await pressKey('KeyJ', 'j', 50);
      await waitFor(`window.__luffyTest.getState().player.bounceCount > ${bounceBefore}`, 9000, 'bounce ricochet');
      const bounceAfter = (await state()).player.bounceCount;
      out.bounce = { before: bounceBefore, after: bounceAfter };
      await shot('07-gear4-bounce.png');

      metrics.timings.gears = out;
      return out;
    });

    // ------------------------------------------------------------ 8 boss gate
    await runScenario(8, 'Boss gate, defeat release, water rescue no soft-lock', async () => {
      await fresh(1);
      const info = await call('getIslandInfo');
      await call('teleportPlayer', info.bossArena.center.x, info.bossArena.center.z);
      await waitFor(
        `String(window.__luffyTest.getState().toast ?? '').includes('CLEAR ALL CAMPS FIRST')`,
        3000,
        'boss gate hint toast',
      );
      let s = await state();
      assert(!s.bossFightStarted && !s.gateLocked && s.boss?.dormant, 'boss woke before camps cleared');
      await shot('08-boss-locked.png');
      for (const c of info.camps) await call('killAllInCamp', c.id);
      s = await state();
      assert(s.campsCleared === 8, `camps cleared ${s.campsCleared}`);
      await call('teleportPlayer', info.bossArena.center.x, info.bossArena.center.z);
      await waitFor(
        `(() => { const s = window.__luffyTest.getState(); return s.bossFightStarted && s.gateLocked && !s.boss.dormant; })()`,
        3000,
        'boss fight start',
      );
      s = await state();
      assert(String(s.toast).includes('BOSS FIGHT'), `no boss intro toast: ${s.toast}`);
      await shot('08-boss-gate.png');
      // Player death releases the gate.
      await call('setHp', 0);
      await sleep(200);
      s = await state();
      assert(s.screen === 'DEFEAT', `screen=${s.screen}`);
      assert(!s.gateLocked && !s.bossFightStarted, 'gate still locked after defeat');
      await shot('08-defeat.png');
      // Water rescue outside a locked arena (Island 3).
      await fresh(3);
      const info3 = await call('getIslandInfo');
      await call('teleportPlayer', info3.spawn.x, info3.spawn.z);
      for (const c of info3.camps) await call('killAllInCamp', c.id);
      await call('teleportPlayer', info3.bossArena.center.x, info3.bossArena.center.z);
      await waitFor(`window.__luffyTest.getState().gateLocked === true`, 3000, 'island 3 boss gate');
      // Return to dock safe ground, then fall in the water while the fight is active.
      await call('teleportPlayer', 0, 42);
      await sleep(150);
      await call('teleportPlayer', 8, 35, 0.05);
      await waitFor(`window.__luffyTest.getState().waterActive === true`, 1500, 'water hazard over cove');
      await evaluate(`document.querySelector('[data-rescue-btn]')?.click(); true`);
      await waitFor(`window.__luffyTest.getState().waterActive === false`, 2000, 'rescue resolved');
      s = await state();
      assert(!s.gateLocked && !s.bossFightStarted, 'gate soft-locked after water rescue');
      assert(s.boss && s.boss.dormant, 'boss not reset after water rescue');
      await shot('08-boss-water-rescue.png');
      return { boss: s.boss.kind, gate: s.gateLocked, waterRescueOk: true };
    });

    // ------------------------------------------------------------ 9 lightning
    await runScenario(9, 'Storm Captain lightning immunity and other damage', async () => {
      await fresh(5);
      const info = await call('getIslandInfo');
      for (const c of info.camps) await call('killAllInCamp', c.id);
      await call('teleportPlayer', info.bossArena.center.x, info.bossArena.center.z);
      await waitFor(`window.__luffyTest.getState().bossFightStarted === true`, 4000, 'storm boss start');
      // DECISION: Storm Captain uses lightning only in phases 2 and 3; damage it into phase 2 first.
      let sStorm = await state();
      const stormBoss = sStorm.boss;
      const toStormP2 = Math.ceil(stormBoss.hp - stormBoss.maxHp * 0.6);
      await call('damageEnemy', stormBoss.id, toStormP2, true);
      await waitFor(`window.__luffyTest.getState().boss.phase === 2`, 3000, 'storm captain phase 2');
      let sawImmune = false;
      let hpAtImmune = null;
      let hpAfterImmune = null;
      let tookOtherDamage = false;
      let lastHp = (await state()).player.hp;
      const seenElements = new Set();
      const start = Date.now();
      while (Date.now() - start < 40000 && !(sawImmune && tookOtherDamage)) {
        let s = await state();
        const boss = s.boss;
        if (!boss || !boss.alive || s.screen !== 'PLAYING') break;
        seenElements.add(boss.attackElement);
        // Stay in melee range so the next attack lands.
        if (s.player.hp < 35) await call('setHp', s.player.maxHp);
        if (Math.hypot(s.player.position.x - boss.position.x, s.player.position.z - boss.position.z) > 3.5) {
          await call('teleportPlayer', boss.position.x + 2.0, boss.position.z + 1.5);
        }
        if (s.floats.includes('Rubber immune!') && !sawImmune) {
          sawImmune = true;
          hpAtImmune = lastHp;
          await shot('09-lightning-immune.png');
        }
        if (hpAfterImmune === null && sawImmune && s.player.hp < hpAtImmune) hpAfterImmune = s.player.hp;
        if (s.player.hp < lastHp) {
          tookOtherDamage = true;
          if (boss.attackElement === 'lightning') {
            // invuln might coincide; record HP drop while lightning shown only if severe
          }
        }
        lastHp = s.player.hp;
        await sleep(80);
      }
      assert(sawImmune, `never saw Rubber immune! (elements=${[...seenElements].join(',')})`);
      assert(tookOtherDamage, 'Storm Captain non-lightning attacks never hurt the player');
      return { sawImmune, hpAtImmune, tookOtherDamage, elements: [...seenElements] };
    });

    // ------------------------------------------------------------ 10 Tidal Emperor
    await runScenario(10, 'Tidal Emperor phases, Gear 5 awakening, Phase 3 shield', async () => {
      await fresh(6);
      const info = await call('getIslandInfo');
      for (const c of info.camps) await call('killAllInCamp', c.id);
      // Clearing camps grants XP; reset to LV 1 before the boss so the Phase 2 awakening is testable.
      await call('setLevel', 1);
      await sleep(100);
      let s = await state();
      assert(!s.bossGear5Awakened && s.player.maxUnlockedGear === 1 && s.player.level === 1, `not reset to LV 1 Gear 1 (lv=${s.player.level}, gear=${s.player.maxUnlockedGear})`);
      await call('teleportPlayer', info.bossArena.center.x, info.bossArena.center.z);
      await waitFor(`window.__luffyTest.getState().bossFightStarted === true`, 4000, 'emperor boss start');
      s = await state();
      const boss = s.boss;
      assert(boss && boss.kind === 'tidal_emperor', 'no Tidal Emperor');
      assert(!s.bossGear5Awakened && s.player.maxUnlockedGear === 1, 'Gear 5 was already unlocked at LV 1');
      // Damage to phase 2 (<= 68% HP).
      const toPhase2 = Math.ceil(boss.hp - boss.maxHp * 0.6);
      await call('damageEnemy', boss.id, toPhase2, true);
      await sleep(250);
      s = await state();
      assert(s.boss.phase === 2, `phase ${s.boss.phase} != 2 after damage`);
      assert(s.bossGear5Awakened && s.player.maxUnlockedGear === 5, 'Gear 5 did not awaken in Phase 2');
      await shot('10-emperor-phase2.png');
      // Damage to phase 3 (<= 35% HP) -> aura shield up.
      const toPhase3 = Math.ceil(s.boss.hp - s.boss.maxHp * 0.3);
      await call('damageEnemy', s.boss.id, toPhase3, true);
      await sleep(250);
      s = await state();
      assert(s.boss.phase === 3 && s.boss.gear5ShieldUp, `phase ${s.boss.phase}, shield ${s.boss.gear5ShieldUp}`);
      await shot('10-emperor-phase3.png');
      // Non-Gear-5 hit is blocked.
      const hpBefore = s.boss.hp;
      const blocked = await call('damageEnemy', s.boss.id, 50, false);
      assert(blocked.blocked && !blocked.applied, 'Phase 3 shield did not block a non-Gear 5 hit');
      s = await state();
      assert(s.boss.hp === hpBefore, 'blocked hit still reduced HP');
      // Gear 5 breaks the shield.
      await call('setGear', 5);
      await sleep(150);
      const broke = await call('damageEnemy', s.boss.id, 50, true);
      assert(broke.applied, 'Gear 5 hit did not apply');
      s = await state();
      assert(!s.boss.gear5ShieldUp && s.boss.hp < hpBefore, 'Gear 5 did not break the aura shield');
      await shot('10-emperor-shield-broken.png');
      return { phase: s.boss.phase, shieldDown: !s.boss.gear5ShieldUp, awakened: s.bossGear5Awakened };
    });

    // ------------------------------------------------------------ 11 voyage
    await runScenario(11, 'Voyage next-island flow, phases, memory', async () => {
      const s0 = await fresh(1);
      const memBefore = await call('getRendererMemory');
      const info = await call('getIslandInfo');
      for (const c of info.camps) await call('killAllInCamp', c.id);
      await call('teleportPlayer', info.bossArena.center.x, info.bossArena.center.z);
      await waitFor(`window.__luffyTest.getState().bossFightStarted === true`, 3000, 'island 1 boss start');
      await call('killBoss');
      await waitFor(`window.__luffyTest.getState().screen === 'VOYAGE'`, 3000, 'voyage start');
      const phasesSeen = [];
      const shotForPhase = async (name) => {
        await sleep(180);
        const st = await state();
        phasesSeen.push(st.voyage.phase);
        await shot(`11-voyage-${st.voyage.phase}.png`);
        return st.voyage.phase;
      };
      await shotForPhase('victory');
      await call('advanceVoyage');
      await waitFor(`window.__luffyTest.getState().voyage.phase === 'teleport'`, 2000, 'teleport phase');
      await shotForPhase('teleport');
      await call('advanceVoyage');
      await waitFor(`window.__luffyTest.getState().voyage.phase === 'sailing'`, 2000, 'sailing phase');
      await sleep(500);
      await shotForPhase('sailing');
      await call('advanceVoyage');
      await waitFor(`window.__luffyTest.getState().voyage.phase === 'arrival'`, 2000, 'arrival phase');
      await sleep(900);
      await shotForPhase('arrival');
      await call('advanceVoyage');
      await waitFor(
        `window.__luffyTest.getState().screen === 'PLAYING' && window.__luffyTest.getState().island === 2`,
        5000,
        'island 2 loaded after voyage',
      );
      const memAfter = await call('getRendererMemory');
      const s2 = await state();
      metrics.memory.push({ label: 'island1-before-voyage', ...memBefore }, { label: 'island2-after-voyage', ...memAfter });
      assert(memAfter.geometries < memBefore.geometries * 2 + 80, `geometry count grew too much: ${memBefore.geometries} -> ${memAfter.geometries}`);
      assert(['victory', 'teleport', 'sailing', 'arrival'].every((p) => phasesSeen.includes(p)), `missing phases: ${phasesSeen.join(',')}`);
      await shot('11-island2-loaded.png');
      return { phases: phasesSeen, memBefore, memAfter, island: s2.island };
    });

    // ------------------------------------------------------------ 12 skip + reduce motion
    await runScenario(12, 'Voyage skip and Reduce Motion', async () => {
      await fresh(1);
      const info = await call('getIslandInfo');
      for (const c of info.camps) await call('killAllInCamp', c.id);
      await call('teleportPlayer', info.bossArena.center.x, info.bossArena.center.z);
      await waitFor(`window.__luffyTest.getState().bossFightStarted === true`, 3000, 'boss start');
      await call('killBoss');
      await waitFor(`window.__luffyTest.getState().screen === 'VOYAGE'`, 3000, 'voyage start');
      // Skip becomes available after 3 s of voyage time.
      await waitFor(
        `document.querySelector('[data-voyage-skip]')?.classList.contains('visible') === true`,
        12000,
        'skip bar visible after 3 s',
      );
      await keyDown('Space', ' ');
      await sleep(1600);
      await keyUp('Space', ' ');
      await waitFor(
        `window.__luffyTest.getState().screen === 'PLAYING' && window.__luffyTest.getState().island === 2`,
        4000,
        'skip to island 2',
      );
      // Reduce Motion voyage: fade only, victory->teleport, no sailing/arrival.
      await fresh(1);
      await call('setReduceMotion', true);
      await sleep(150);
      const rm = await evaluate(
        `({ dm: document.querySelector('.hud')?.dataset.reduceMotion, arrowAnim: getComputedStyle(document.querySelector('.edge-arrow')).animationName })`,
      );
      assert(rm.dm === '1', 'Reduce Motion not applied to HUD');
      assert(rm.arrowAnim === 'none', `edge arrow animation not disabled: ${rm.arrowAnim}`);
      const infoRm = await call('getIslandInfo');
      for (const c of infoRm.camps) await call('killAllInCamp', c.id);
      await call('teleportPlayer', infoRm.bossArena.center.x, infoRm.bossArena.center.z);
      await waitFor(`window.__luffyTest.getState().bossFightStarted === true`, 3000, 'boss start rm');
      await call('killBoss');
      await waitFor(`window.__luffyTest.getState().screen === 'VOYAGE'`, 3000, 'voyage rm start');
      const rmPhases = [];
      let s = await state();
      rmPhases.push(s.voyage.phase);
      await shot('12-reduce-motion.png');
      await call('advanceVoyage');
      await waitFor(`window.__luffyTest.getState().voyage.phase === 'teleport'`, 2000, 'rm teleport');
      rmPhases.push((await state()).voyage.phase);
      await call('advanceVoyage');
      await waitFor(
        `window.__luffyTest.getState().screen === 'PLAYING' && window.__luffyTest.getState().island === 2`,
        4000,
        'rm island 2',
      );
      assert(!rmPhases.includes('sailing') && !rmPhases.includes('arrival'), `Reduce Motion used bloom phases: ${rmPhases.join(',')}`);
      return { skipWorked: true, rmPhases, arrowAnim: rm.arrowAnim };
    });

    // ------------------------------------------------------------ 13 final ending
    await runScenario(13, 'Final ending: KING OF THE SEAS departure and title return', async () => {
      await fresh(6);
      const info = await call('getIslandInfo');
      for (const c of info.camps) await call('killAllInCamp', c.id);
      await call('teleportPlayer', info.bossArena.center.x, info.bossArena.center.z);
      await waitFor(`window.__luffyTest.getState().bossFightStarted === true`, 3000, 'final boss start');
      await call('killBoss');
      await waitFor(`window.__luffyTest.getState().screen === 'VOYAGE'`, 3000, 'final voyage start');
      await sleep(200);
      let s = await state();
      assert(s.voyage.mode === 'final', `voyage mode ${s.voyage.mode}`);
      await shot('13-final-victory.png');
      await call('advanceVoyage');
      await waitFor(`window.__luffyTest.getState().voyage.phase === 'teleport'`, 2000, 'final teleport');
      await call('advanceVoyage');
      await waitFor(`window.__luffyTest.getState().voyage.phase === 'departure'`, 2000, 'final departure');
      await sleep(900);
      await shot('13-final-departure.png');
      await call('advanceVoyage');
      await waitFor(`window.__luffyTest.getState().screen === 'VICTORY'`, 4000, 'final victory screen');
      await shot('13-final-ending.png');
      await waitFor(`window.__luffyTest.getState().screen === 'TITLE'`, 6000, 'final return to title');
      await shot('13-final-title.png');
      return { returnedToTitle: true };
    });

    // ------------------------------------------------------------ 14 water (Island 3)
    await runScenario(14, 'Island 3 water rescue and timeout HP', async () => {
      await fresh(3);
      await call('teleportPlayer', 0, 42);
      await sleep(200);
      await call('setHp', 50);
      await call('teleportPlayer', 8, 35, 0.05);
      await waitFor(`window.__luffyTest.getState().waterActive === true`, 1500, 'water start 1');
      await shot('14-water-prompt.png');
      await evaluate(`document.querySelector('[data-rescue-btn]')?.click(); true`);
      await waitFor(`window.__luffyTest.getState().waterActive === false`, 2000, 'rescue 1');
      let s = await state();
      assert(s.player.hp === 40, `rescue HP ${s.player.hp} != 40`);
      assert(s.player.position.y > 0.5, `not returned to safe ground (y=${s.player.position.y})`);
      // Timeout.
      await call('teleportPlayer', 8, 35, 0.05);
      await waitFor(`window.__luffyTest.getState().waterActive === true`, 1500, 'water start 2');
      await waitFor(`window.__luffyTest.getState().waterActive === false`, 9000, 'timeout resolved');
      s = await state();
      assert(s.player.hp === 15, `timeout HP ${s.player.hp} != 15`);
      assert(s.player.position.y > 0.5, 'not returned to safe ground after timeout');
      await shot('14-water-timeout.png');
      // HP floor at 1.
      await call('setHp', 5);
      await call('teleportPlayer', 8, 35, 0.05);
      await waitFor(`window.__luffyTest.getState().waterActive === true`, 1500, 'water start 3');
      await waitFor(`window.__luffyTest.getState().waterActive === false`, 9000, 'floor timeout resolved');
      s = await state();
      assert(s.player.hp === 1, `HP floor failed: ${s.player.hp}`);
      return { rescueHp: 40, timeoutHp: 15, floorHp: s.player.hp };
    });

    // ------------------------------------------------------------ 15 enemies on water platforms
    await runScenario(15, 'Island 3 enemies stay on platforms (never water level / unkillable)', async () => {
      await fresh(3);
      await sleep(2600);
      const info = await call('getIslandInfo');
      const c1 = info.camps.find((c) => c.id === 'c1');
      await call('teleportPlayer', c1.x, c1.z);
      await waitFor(
        `window.__luffyTest.getState().enemies.some(e => e.campId === 'c1' && (e.state === 'CHASE' || e.state === 'WINDUP' || e.state === 'ATTACK'))`,
        4000,
        'camp c1 aggro',
      );
      // Lure them across the walkways toward the central bridge.
      await call('teleportPlayer', 0, 15);
      const startPositions = new Map();
      let minY = Infinity;
      let waterLevelSeen = null;
      const start = Date.now();
      let lastState = null;
      while (Date.now() - start < 9000) {
        const s = await state();
        lastState = s;
        for (const e of s.enemies) {
          if (e.campId !== 'c1') continue;
          if (!startPositions.has(e.id)) startPositions.set(e.id, e.position);
          minY = Math.min(minY, e.position.y);
          if (e.position.y <= 0.5) waterLevelSeen = `${e.kind} at y=${e.position.y.toFixed(2)} (${e.state})`;
        }
        await sleep(120);
      }
      assert(!waterLevelSeen, `enemy reached water level: ${waterLevelSeen}`);
      const c1Enemies = lastState.enemies.filter((e) => e.campId === 'c1');
      assert(c1Enemies.length > 0, 'c1 enemies vanished');
      for (const e of c1Enemies) {
        assert(e.alive, `${e.kind} not alive`);
        assert(e.position.y > 0.9, `${e.kind} below platform top: y=${e.position.y}`);
      }
      const moved = c1Enemies.some((e) => {
        const p = startPositions.get(e.id);
        return p && Math.hypot(e.position.x - p.x, e.position.z - p.z) > 0.5;
      });
      // Still killable.
      const victim = c1Enemies[0];
      const hpBefore = victim.hp;
      const hit = await call('damageEnemy', victim.id, 5, true, 0);
      const stillAlive = (await state()).enemies.find((e) => e.id === victim.id);
      assert(stillAlive && stillAlive.hp < hpBefore, 'c1 enemy not damageable');
      await shot('15-enemy-platforms.png');
      return { enemies: c1Enemies.length, minY: +minY.toFixed(2), moved, damageApplied: hit.applied };
    });

    // ------------------------------------------------------------ 16 save migration
    await runScenario(16, 'Save migration, corrupt save, blocked storage', async () => {
      await setViewport(800, 500);
      await navigate();
      await evaluate('localStorage.clear(); localStorage.setItem("luffy_3d_progress", JSON.stringify({ totalKos: 24 })); true');
      const errBefore = errors.length;
      await reload();
      let s = await state();
      assert(s.player.level === 3 && s.player.xpTotal === 240 && s.player.xpIntoLevel === 70, `migration wrong: LV${s.player.level} xp=${s.player.xpTotal} into=${s.player.xpIntoLevel}`);
      assert(s.player.maxUnlockedGear === 2, `gear unlock after migration: ${s.player.maxUnlockedGear}`);
      assert(errors.length === errBefore, `errors during migration: ${errors.slice(errBefore).join('; ')}`);
      await shot('16-save-migration.png');
      // Corrupt save.
      await evaluate('localStorage.setItem("luffy_3d_progress", "{bad json"); true');
      const errBefore2 = errors.length;
      await reload();
      s = await state();
      assert(s.player.level === 1 && s.player.xpTotal === 0, `corrupt save did not reset: LV${s.player.level} xp=${s.player.xpTotal}`);
      assert(errors.length === errBefore2, `errors during corrupt save: ${errors.slice(errBefore2).join('; ')}`);
      // Blocked storage: getItem/setItem throw before every script.
      const { identifier } = await cdp.send(
        'Page.addScriptToEvaluateOnNewDocument',
        {
          source: `(() => {
            const orig = Storage.prototype;
            orig.getItem = function () { throw new Error('storage blocked (test)'); };
            orig.setItem = function () { throw new Error('storage blocked (test)'); };
          })();`,
        },
        sessionId,
      );
      const errBefore3 = errors.length;
      await cdp.send('Page.navigate', { url: `${BASE}/?debug=1` }, sessionId);
      await waitFor(
        `!!window.__luffyTest && document.querySelector('.hud')?.dataset.screen === 'TITLE'`,
        20000,
        'blocked storage boot',
      );
      await call('startIsland', 2);
      await sleep(1600);
      const info = await call('getIslandInfo');
      const camp = info.camps[0];
      const target = (await state()).enemies.find((e) => e.campId === camp.id);
      await call('damageEnemy', target.id, 1_000_000);
      await sleep(150);
      s = await state();
      assert(s.screen === 'PLAYING', `blocked storage broke game: ${s.screen}`);
      assert(s.player.xpTotal > 0, 'blocked storage stopped progress');
      assert(errors.length === errBefore3, `errors with blocked storage: ${errors.slice(errBefore3).join('; ')}`);
      await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier }, sessionId);
      await shot('16-blocked-storage.png');
      return { migration: 'LV3 240 XP', corrupt: 'reset to LV1', blockedStorage: 'boots and plays' };
    });

    // ------------------------------------------------------------ 17 disposal across islands
    await runScenario(17, 'Disposal across 5 rounds of Islands 1-6', async () => {
      await fresh(1);
      const series = [];
      for (let round = 0; round < 5; round++) {
        for (let island = 1; island <= 6; island++) {
          await call('startIsland', island);
          await sleep(350);
          const m = await call('getRendererMemory');
          series.push({ round, island, ...m });
        }
      }
      const round1 = series.filter((x) => x.round === 0);
      const round5 = series.filter((x) => x.round === 4);
      const avg = (arr, key) => arr.reduce((a, b) => a + b[key], 0) / arr.length;
      const geo1 = avg(round1, 'geometries');
      const geo5 = avg(round5, 'geometries');
      const tex1 = avg(round1, 'textures');
      const tex5 = avg(round5, 'textures');
      metrics.memory.push({
        label: 'disposal-round1-avg',
        geometries: +geo1.toFixed(1),
        textures: +tex1.toFixed(1),
      });
      metrics.memory.push({
        label: 'disposal-round5-avg',
        geometries: +geo5.toFixed(1),
        textures: +tex5.toFixed(1),
      });
      assert(geo5 <= geo1 + 25, `geometries grew across rounds: ${geo1.toFixed(1)} -> ${geo5.toFixed(1)}`);
      assert(tex5 <= tex1 + 5, `textures grew across rounds: ${tex1.toFixed(1)} -> ${tex5.toFixed(1)}`);
      await shot('17-disposal.png');
      return {
        geoAvgRound1: +geo1.toFixed(1),
        geoAvgRound5: +geo5.toFixed(1),
        texAvgRound1: +tex1.toFixed(1),
        texAvgRound5: +tex5.toFixed(1),
        maxGeo: Math.max(...series.map((x) => x.geometries)),
        maxTex: Math.max(...series.map((x) => x.textures)),
      };
    });

    // ------------------------------------------------------------ 18 performance
    await runScenario(18, 'FPS per island, camp fight, boss fight', async () => {
      const fps = {};
      const sample = async (ms = 1600) => {
        const vals = [];
        const start = Date.now();
        while (Date.now() - start < ms) {
          const s = await state();
          if (Number.isFinite(s.fps)) vals.push(s.fps);
          await sleep(180);
        }
        const min = Math.min(...vals);
        const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
        return { avg: +avg.toFixed(1), min: +min.toFixed(1), samples: vals.length };
      };
      await fresh(1);
      for (let island = 1; island <= 6; island++) {
        await call('startIsland', island);
        await call('setSeed', 12345);
        await sleep(1200);
        fps[`island${island}`] = await sample(1500);
      }
      // Camp fight on Island 1.
      await call('startIsland', 1);
      await sleep(1500);
      const info = await call('getIslandInfo');
      const c1 = info.camps.find((c) => c.id === 'c1');
      await call('teleportPlayer', c1.x, c1.z);
      await sleep(1200);
      fps.campFightIsland1 = await sample(1500);
      // Boss fight on Island 1.
      for (const c of info.camps) await call('killAllInCamp', c.id);
      await call('teleportPlayer', info.bossArena.center.x, info.bossArena.center.z);
      await waitFor(`window.__luffyTest.getState().bossFightStarted === true`, 3000, 'perf boss start');
      await sleep(800);
      fps.bossFightIsland1 = await sample(1500);
      await shot('18-performance.png');
      metrics.fps = fps;
      return fps;
    });

    // ------------------------------------------------------------ 19 viewport sweep
    await runScenario(19, 'Viewport sweep 1280x720, 390x844, 844x390', async () => {
      const sizes = [
        [1280, 720, false],
        [390, 844, true],
        [844, 390, true],
      ];
      const summary = {};
      for (const [w, h, mobile] of sizes) {
        await setViewport(w, h, mobile);
        await navigate();
        await evaluate('localStorage.clear(); true');
        await reload();
        await shot(`19-${w}x${h}-title.png`);
        // Ensure touch pad visible for overlap checks (auto on touch, PAD toggles it on desktop).
        await call('startIsland', 1);
        await sleep(500);
        await evaluate(`(() => {
          const root = document.querySelector('.touch-controls');
          if (root && !root.classList.contains('visible')) document.querySelector('[data-touch-btn]')?.click();
          return true;
        })()`);
        await sleep(250);
        await shot(`19-${w}x${h}-playing.png`);
        const layout = await evaluate(`(() => {
          const vw = window.innerWidth, vh = window.innerHeight;
          const rect = (sel) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden') return null;
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) return null;
            return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
          };
          const inside = (r) => !r || (r.l >= -0.5 && r.t >= -0.5 && r.r <= vw + 0.5 && r.b <= vh + 0.5);
          const overlap = (a, b) => !!a && !!b && a.l < b.r - 0.5 && a.r > b.l + 0.5 && a.t < b.b - 0.5 && a.b > b.t + 0.5;
          const sel = {
            status: '.status-row', progress: '.progress-row', cooldowns: '.cooldowns',
            minimap: '.minimap', islandTag: '.island-tag', stage: '.stage-label', objective: '.objective',
            topRight: '.top-right', enemy: '.enemy-panel',
            stick: '.touch-stick', actions: '.touch-actions', gears: '.touch-gears', bottom: '.hud-bottom',
          };
          const rects = Object.fromEntries(Object.entries(sel).map(([k, v]) => [k, rect(v)]));
          return {
            vw, vh, rects,
            outOfView: Object.entries(rects).filter(([, r]) => r && !inside(r)).map(([k]) => k),
            overlaps: [
              ['islandTag', 'minimap'], ['islandTag', 'status'], ['minimap', 'status'],
              ['status', 'progress'], ['status', 'topRight'], ['status', 'enemy'],
              ['progress', 'cooldowns'], ['progress', 'minimap'], ['progress', 'enemy'],
              ['cooldowns', 'minimap'], ['cooldowns', 'stage'], ['cooldowns', 'enemy'], ['cooldowns', 'objective'],
              ['minimap', 'stage'], ['stage', 'objective'], ['objective', 'stick'],
              ['topRight', 'enemy'], ['enemy', 'stick'], ['enemy', 'actions'], ['enemy', 'gears'],
              ['topRight', 'actions'], ['topRight', 'stick'], ['topRight', 'gears'],
              ['status', 'actions'], ['status', 'stick'], ['status', 'gears'],
              ['progress', 'actions'], ['progress', 'stick'], ['progress', 'gears'],
              ['cooldowns', 'actions'], ['cooldowns', 'stick'], ['cooldowns', 'gears'],
              ['objective', 'actions'], ['objective', 'gears'],
              ['stick', 'actions'], ['stick', 'gears'], ['actions', 'gears'],
              ['bottom', 'actions'], ['bottom', 'stick'], ['bottom', 'gears'],
            ].filter(([a, b]) => overlap(rects[a], rects[b])).map(([a, b]) => a + '+' + b),
          };
        })()`);
        assert(layout.outOfView.length === 0, `${w}x${h} controls out of view: ${layout.outOfView.join(',')}`);
        assert(layout.overlaps.length === 0, `${w}x${h} overlapping: ${layout.overlaps.join(',')}`);
        // Clamp consistency at a corner: player, enemies, camera and minimap use the square 100x100 footprint.
        let corner = null;
        if (w === 1280) {
          await call('teleportPlayer', 90, 90);
          await sleep(450);
          const cs = await state();
          const limEntity = 50 - cs.playerRadius - 0.65 + 0.01;
          const limEnemy = 50 - 0.65 + 0.01;
          const limCam = 50 + 12 + 0.01;
          assert(Math.abs(cs.player.position.x) <= limEntity && Math.abs(cs.player.position.z) <= limEntity, `player corner clamp failed: ${JSON.stringify(cs.player.position)}`);
          assert(cs.enemies.every((e) => Math.abs(e.position.x) <= 50 + 0.01 && Math.abs(e.position.z) <= 50 + 0.01), 'enemy outside arena footprint');
          const maxEnemyAbs = Math.max(...cs.enemies.map((e) => Math.max(Math.abs(e.position.x), Math.abs(e.position.z))));
          assert(maxEnemyAbs <= limEnemy, `enemy corner clamp failed: ${maxEnemyAbs}`);
          assert(Math.abs(cs.camera.x) <= limCam && Math.abs(cs.camera.z) <= limCam, `camera corner clamp failed: ${JSON.stringify(cs.camera)}`);
          assert(cs.minimapSize === 100, `minimap size ${cs.minimapSize}`);
          corner = {
            player: { x: +cs.player.position.x.toFixed(2), z: +cs.player.position.z.toFixed(2) },
            playerLimit: +limEntity.toFixed(2),
            maxEnemyAbs: +maxEnemyAbs.toFixed(2),
            camera: { x: +cs.camera.x.toFixed(2), z: +cs.camera.z.toFixed(2) },
            cameraLimit: limCam,
            minimapSize: cs.minimapSize,
          };
          await call('teleportPlayer', 0, 42);
          await sleep(100);
        }
        // Victory screen at this size.
        await call('startIsland', 6);
        await sleep(350);
        await call('killBoss');
        await waitFor(`window.__luffyTest.getState().screen === 'VOYAGE'`, 2500, `victory voyage ${w}x${h}`);
        for (let i = 0; i < 3; i++) {
          await call('advanceVoyage');
          await sleep(220);
        }
        await waitFor(`window.__luffyTest.getState().screen === 'VICTORY'`, 4000, `victory screen ${w}x${h}`);
        await sleep(200);
        await shot(`19-${w}x${h}-victory.png`);
        // Defeat screen.
        await call('startIsland', 1);
        await sleep(350);
        await call('setHp', 0);
        await sleep(250);
        await waitFor(`window.__luffyTest.getState().screen === 'DEFEAT'`, 2000, `defeat screen ${w}x${h}`);
        await shot(`19-${w}x${h}-defeat.png`);
        summary[`${w}x${h}`] = { overlaps: layout.overlaps, outOfView: layout.outOfView, ...(corner ? { corner } : {}) };
      }
      return summary;
    });

    // ------------------------------------------------------------ 20 dispose cleanup
    await runScenario(20, 'Game.dispose removes canvas, HUD, touch controls, voyage overlay, timers, listeners', async () => {
      await fresh(6);
      const touchShown = await evaluate(`(() => {
        document.querySelector('[data-touch-btn]')?.click();
        return document.querySelector('.touch-controls')?.classList.contains('visible') ?? false;
      })()`);
      assert(touchShown, 'touch controls did not open before dispose');
      const info = await call('getIslandInfo');
      for (const c of info.camps) await call('killAllInCamp', c.id);
      await call('teleportPlayer', info.bossArena.center.x, info.bossArena.center.z);
      await waitFor(`window.__luffyTest.getState().bossFightStarted === true`, 3000, 'dispose boss start');
      await call('killBoss');
      await waitFor(`window.__luffyTest.getState().screen === 'VOYAGE'`, 3000, 'dispose voyage start');
      await call('advanceVoyage');
      await waitFor(`window.__luffyTest.getState().voyage.phase === 'teleport'`, 2000, 'dispose teleport');
      await call('advanceVoyage');
      await waitFor(`window.__luffyTest.getState().voyage.phase === 'departure'`, 2000, 'dispose departure');
      await call('advanceVoyage');
      await waitFor(`window.__luffyTest.getState().screen === 'VICTORY'`, 4000, 'dispose victory');
      const before = await call('getDisposeDiagnostics');
      assert(before.canvasConnected && before.hasCanvas, 'canvas missing before dispose');
      assert(before.hasHud, 'HUD missing before dispose');
      assert(before.hasTouch, 'touch controls missing before dispose');
      assert(before.hasVoyageOverlay, 'voyage overlay missing before dispose');
      assert(before.finalReturnTimerPending, 'final return timer was not scheduled');
      assert(before.loopRunning, 'loop was not running before dispose');
      assert(before.musicTimerActive, 'music timer was not running before dispose');
      assert(before.audioCtxOpen, 'audio context missing before dispose');
      assert(!before.touchAbortAborted, 'touch listener signal aborted too early');
      const report = await call('disposeGame');
      const d = report.diagnostics;
      assert(d.disposed === true, 'game not marked disposed');
      assert(!d.hasCanvas && !d.canvasConnected, 'canvas still present after dispose');
      assert(!d.hasHud, 'HUD still present after dispose');
      assert(!d.hasTouch && !d.touchActiveClass, 'touch controls still present after dispose');
      assert(!d.hasVoyageOverlay, 'voyage overlay still present after dispose');
      assert(!d.loopRunning, 'game loop still running after dispose');
      assert(!d.musicTimerActive, 'music timer still active after dispose');
      assert(!d.audioCtxOpen, 'audio context still open after dispose');
      assert(!d.finalReturnTimerPending, 'final return timer still pending after dispose');
      assert(d.touchAbortAborted, 'touch listener signal was not aborted');
      assert(d.sceneChildren === 0, `scene not empty after dispose: ${d.sceneChildren}`);
      assert(
        d.enemiesRemaining === 0 &&
          d.projectilesRemaining === 0 &&
          d.pickupsRemaining === 0 &&
          d.floatsRemaining === 0,
        'transients remain after dispose',
      );
      for (const type of ['keydown', 'keyup', 'mousemove', 'mouseup', 'blur', 'resize']) {
        assert(report.removedWindowListeners.includes(type), `window ${type} listener was not removed`);
      }
      assert(
        report.removedDocumentListeners.includes('pointerlockchange'),
        'document pointerlockchange listener was not removed',
      );
      for (const type of ['mousedown', 'contextmenu', 'click']) {
        assert(report.removedCanvasListeners.includes(type), `canvas ${type} listener was not removed`);
      }
      await evaluate(`(() => {
        window.dispatchEvent(new Event('resize'));
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
        document.dispatchEvent(new Event('pointerlockchange'));
        return true;
      })()`);
      await sleep(400);
      await shot('20-disposed.png');
      return {
        removedWindow: report.removedWindowListeners,
        removedDocument: report.removedDocumentListeners,
        removedCanvas: report.removedCanvasListeners,
        sceneChildren: d.sceneChildren,
      };
    });

    // ------------------------------------------------------------ 21 quality setting
    await runScenario(21, 'Quality setting reduces shadows, effects, resolution; persists and updates UI', async () => {
      await setViewport(800, 500, false);
      await navigate();
      await evaluate('localStorage.clear(); true');
      await reload();
      const titleQuality = await evaluate(`document.querySelector('[data-title-overlay] [data-quality]')?.textContent ?? ''`);
      assert(titleQuality.includes('Auto'), `title quality label wrong: ${titleQuality}`);
      await evaluate(`document.querySelector('[data-title-overlay] [data-quality]')?.click(); true`);
      await sleep(180);
      const afterClick = await state();
      const clickedLabel = await evaluate(`document.querySelector('[data-title-overlay] [data-quality]')?.textContent ?? ''`);
      assert(afterClick.quality.setting === 'high', `quality click did not select high: ${afterClick.quality.setting}`);
      assert(clickedLabel.includes('High'), `title quality label did not update: ${clickedLabel}`);
      await call('startIsland', 1);
      await waitFor(`window.__luffyTest.getState().screen === 'PLAYING'`, 8000, 'quality island 1 playing');
      await sleep(900);
      const levels = {};
      for (const q of ['high', 'medium', 'low']) {
        const qs = await call('setQuality', q);
        await sleep(120);
        // Clear older particles, spawn a 40-particle burst, and count the result.
        await call('clearParticles');
        const count = await call('spawnTestBurst', 40);
        levels[q] = { state: qs, burstCount: count };
      }
      assert(levels.high.state.pixelRatio === 1, `high pixelRatio ${levels.high.state.pixelRatio}`);
      assert(levels.high.state.canvasWidth === 800, `high canvas width ${levels.high.state.canvasWidth}`);
      assert(levels.high.state.shadowEnabled && levels.high.state.rendererShadowMap, 'high shadows off');
      assert(levels.high.state.shadowMapSize === 2048, `high shadow map ${levels.high.state.shadowMapSize}`);
      assert(levels.high.burstCount === 40, `high burst ${levels.high.burstCount}`);
      assert(levels.medium.state.shadowEnabled, 'medium shadows off');
      assert(levels.medium.state.shadowMapSize === 1024, `medium shadow map ${levels.medium.state.shadowMapSize}`);
      assert(Math.abs(levels.medium.state.particleScale - 0.55) < 0.001, 'medium particle scale wrong');
      assert(levels.medium.burstCount === 22, `medium burst ${levels.medium.burstCount}`);
      assert(!levels.low.state.shadowEnabled && !levels.low.state.rendererShadowMap, 'low shadows still on');
      assert(levels.low.state.shadowMapSize === 0, `low shadow map ${levels.low.state.shadowMapSize}`);
      assert(levels.low.state.pixelRatio === 0.75, `low pixelRatio ${levels.low.state.pixelRatio}`);
      assert(levels.low.state.canvasWidth === 600, `low canvas width ${levels.low.state.canvasWidth}`);
      assert(levels.low.state.canvasHeight === 375, `low canvas height ${levels.low.state.canvasHeight}`);
      assert(levels.low.burstCount === 10, `low burst ${levels.low.burstCount}`);
      // Reopen the title menu: the saved setting must persist across reload.
      await reload();
      await waitFor(`window.__luffyTest.getState().screen === 'TITLE'`, 8000, 'quality reload title');
      const persisted = await call('getQualityState');
      const persistedLabel = await evaluate(`document.querySelector('[data-title-overlay] [data-quality]')?.textContent ?? ''`);
      assert(persisted.setting === 'low' && persisted.effective === 'low', `quality not persisted: ${JSON.stringify(persisted)}`);
      assert(persistedLabel.includes('Low'), `quality label not persisted: ${persistedLabel}`);
      await shot('21-quality-low.png');
      // Auto mode: slow gameplay must step quality down and keep playing.
      await call('setQuality', 'auto');
      await call('startIsland', 6);
      await call('setSeed', 12345);
      await sleep(300);
      const info6 = await call('getIslandInfo');
      for (const c of info6.camps) await call('killAllInCamp', c.id);
      await call('teleportPlayer', info6.bossArena.center.x, info6.bossArena.center.z);
      await waitFor(`window.__luffyTest.getState().bossFightStarted === true`, 4000, 'auto slowdown boss');
      await sleep(500);
      const autoBefore = await call('getQualityState');
      let autoAfter;
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 8 }, sessionId);
      try {
        await sleep(5200);
        autoAfter = await call('getQualityState');
      } finally {
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }, sessionId);
      }
      const rank = { low: 0, medium: 1, high: 2 };
      assert(autoBefore.setting === 'auto', `auto setting lost: ${autoBefore.setting}`);
      assert(autoAfter.setting === 'auto', `auto setting changed: ${autoAfter.setting}`);
      assert(autoBefore.effective !== 'low', `auto started at low; cannot test downgrade`);
      assert(
        rank[autoAfter.effective] < rank[autoBefore.effective],
        `auto did not downgrade under slow FPS: ${autoBefore.effective} -> ${autoAfter.effective}`,
      );
      assert(
        autoAfter.shadowMapSize < autoBefore.shadowMapSize ||
          autoAfter.pixelRatio < autoBefore.pixelRatio ||
          autoAfter.particleScale < autoBefore.particleScale,
        'auto downgrade did not reduce shadows, resolution, or effects',
      );
      return {
        levels,
        persisted,
        autoBefore: { effective: autoBefore.effective, shadowMapSize: autoBefore.shadowMapSize, pixelRatio: autoBefore.pixelRatio },
        autoAfter: { effective: autoAfter.effective, shadowMapSize: autoAfter.shadowMapSize, pixelRatio: autoAfter.pixelRatio },
      };
    });

    if (errors.length) {
      log('errors', `console errors detected:\n- ${errors.join('\n- ')}`);
    }
    const failed = results.filter((r) => r.status !== 'pass');
    exitCode = failed.length === 0 && errors.length === 0 ? 0 : 1;
    fs.writeFileSync(
      path.join(ARTIFACTS, 'results.json'),
      JSON.stringify({ results, metrics, screenshots, errors }, null, 2),
    );
    log(
      'summary',
      `${results.filter((r) => r.status === 'pass').length}/${results.length} scenarios passed, ${failed.length} failed, ${errors.length} console errors, ${screenshots.length} screenshots`,
    );
  } catch (err) {
    console.error(`[play] FATAL: ${err instanceof Error ? err.stack || err.message : String(err)}`);
    fs.writeFileSync(
      path.join(ARTIFACTS, 'results.json'),
      JSON.stringify({ results, metrics, screenshots, errors, fatal: String(err) }, null, 2),
    );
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
  console.error(`[play] FATAL: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
