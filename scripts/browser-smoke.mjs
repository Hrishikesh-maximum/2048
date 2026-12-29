import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

function findBrowserExecutable() {
  const candidates = [
    process.env.BROWSER_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function reserveFreeServer() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Could not resolve free TCP port')));
        return;
      }
      resolve({ server, port: address.port });
    });
  });
}

async function getDistinctFreePorts(count) {
  const reservations = [];
  try {
    for (let i = 0; i < count; i++) {
      reservations.push(await reserveFreeServer());
    }
    return reservations.map((r) => r.port);
  } finally {
    await Promise.all(
      reservations.map(({ server }) => new Promise((resolve) => server.close(() => resolve())))
    );
  }
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.eventHandlers = new Set();
    this.opened = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || 'CDP error'));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const handler of this.eventHandlers) {
          handler(msg);
        }
      }
    });
  }

  onEvent(handler) {
    this.eventHandlers.add(handler);
  }

  async call(method, params = {}, sessionId) {
    await this.opened;
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }

  async close() {
    this.ws.close();
  }
}

async function waitForHttp(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function main() {
  const distSw = path.resolve(process.cwd(), 'dist', 'sw.js');
  if (!fs.existsSync(distSw)) {
    throw new Error('dist/sw.js not found — run `npm run build` first.');
  }
  const swText = fs.readFileSync(distSw, 'utf8');
  if (swText.includes('__SW_CACHE_VERSION__')) {
    throw new Error('dist/sw.js cache version placeholder was not stamped during build.');
  }

  const browserPath = findBrowserExecutable();
  if (!browserPath) {
    if (process.env.CI === 'true') {
      throw new Error('No Chromium/Chrome binary found for CI browser smoke check.');
    }
    console.log('SKIP_BROWSER_SMOKE: No Chromium/Edge binary detected on PATH.');
    return;
  }

  const [previewPort, cdpPort] = await getDistinctFreePorts(2);

  const viteBin = path.resolve(process.cwd(), 'node_modules', 'vite', 'bin', 'vite.js');
  const preview = spawn(
    process.execPath,
    [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(previewPort), '--strictPort'],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );
  let previewErr = '';
  preview.stderr?.on('data', (chunk) => {
    previewErr += String(chunk);
  });

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), '2048-cdp-'));
  const ciLinuxFlags =
    process.platform === 'linux' && (process.env.CI === 'true' || process.env.BROWSER_NO_SANDBOX === '1')
      ? ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
      : [];
  const browser = spawn(
    browserPath,
    [
      '--headless=new',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      ...ciLinuxFlags,
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  try {
    try {
      await waitForHttp(`http://127.0.0.1:${previewPort}/`);
    } catch (err) {
      throw new Error(`${err instanceof Error ? err.message : String(err)} ${previewErr}`.trim());
    }
    const swRes = await fetch(`http://127.0.0.1:${previewPort}/sw.js`);
    const servedSw = await swRes.text();
    if (servedSw.includes('__SW_CACHE_VERSION__')) {
      throw new Error('Served /sw.js still contains unstamped version token.');
    }

    const versionRes = await waitForHttp(`http://127.0.0.1:${cdpPort}/json/version`);
    const versionJson = await versionRes.json();
    const client = new CdpClient(versionJson.webSocketDebuggerUrl);

    const runtimeErrors = [];
    client.onEvent((msg) => {
      if (msg.method === 'Runtime.exceptionThrown') {
        runtimeErrors.push(
          msg.params?.exceptionDetails?.exception?.description ||
            msg.params?.exceptionDetails?.text ||
            'Uncaught Runtime exception'
        );
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const text = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        runtimeErrors.push(`console.error: ${text}`);
      }
    });

    try {
      const { targetId } = await client.call('Target.createTarget', {
        url: `http://127.0.0.1:${previewPort}/`,
      });
      const { sessionId } = await client.call('Target.attachToTarget', {
        targetId,
        flatten: true,
      });

      await client.call('Page.enable', {}, sessionId);
      await client.call('Runtime.enable', {}, sessionId);
      await client.call('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 2,
        mobile: true,
      }, sessionId);
      await client.call('Page.navigate', { url: `http://127.0.0.1:${previewPort}/` }, sessionId);
      await new Promise((r) => setTimeout(r, 1400));

      const evalJs = async (expression) => {
        const res = await client.call(
          'Runtime.evaluate',
          { expression, returnByValue: true, awaitPromise: true },
          sessionId
        );
        if (res.exceptionDetails) {
          throw new Error(JSON.stringify(res.exceptionDetails));
        }
        return res.result?.value;
      };

      const portrait = await evalJs(`(() => {
        const board = document.querySelector('[class*="aspect-square"]');
        const railToggle = document.querySelector('aside button[aria-expanded]');
        const errText = document.body.innerText.includes('Something went wrong');
        return {
          hasBoard: Boolean(board),
          boardWidth: board ? Math.round(board.getBoundingClientRect().width) : 0,
          overflowX: document.documentElement.scrollWidth - window.innerWidth,
          railHeight: railToggle ? Math.round(railToggle.getBoundingClientRect().height) : 0,
          hasError: errText,
        };
      })()`);

      if (!portrait.hasBoard || portrait.hasError || portrait.boardWidth < 260) {
        throw new Error(`Portrait smoke failed: ${JSON.stringify(portrait)}`);
      }
      if (portrait.overflowX > 1) {
        throw new Error(`Portrait horizontal overflow detected: ${portrait.overflowX}px`);
      }
      if (portrait.railHeight < 44) {
        throw new Error(`Mobile rail toggle <44px: ${portrait.railHeight}px`);
      }

      // Verify three-dot More options sheet on mobile portrait renders inside viewport (not clipped above URL bar)
      await evalJs(`document.querySelector('button[aria-label="More options"]')?.click()`);
      await new Promise((r) => setTimeout(r, 250));
      const portraitMoreCheck = await evalJs(`(() => {
        const m = document.querySelector('[role="menu"]');
        if (!m) return { ok: false, reason: 'missing menu' };
        const rect = m.getBoundingClientRect();
        const firstItem = m.querySelector('[role="menuitem"]');
        const hitOk = firstItem
          ? (() => {
              const r = firstItem.getBoundingClientRect();
              const hit = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
              return Boolean(hit && m.contains(hit));
            })()
          : false;
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return {
          ok: rect.top >= 0 && rect.bottom <= window.innerHeight + 1 && hitOk,
          top: Math.round(rect.top),
          bottom: Math.round(rect.bottom),
          vh: window.innerHeight,
          hitOk,
        };
      })()`);
      if (!portraitMoreCheck.ok) {
        throw new Error(`Portrait More options menu clipped or unreachable: ${JSON.stringify(portraitMoreCheck)}`);
      }
      await new Promise((r) => setTimeout(r, 200));

      // Verify Header mode selector sheet on mobile portrait stays inside viewport even after opening mobile rail
      await evalJs(`(() => {
        document.querySelector('aside button[aria-expanded]')?.click();
        document.querySelector('button[aria-label="Choose board size and game mode"]')?.click();
      })()`);
      await new Promise((r) => setTimeout(r, 250));
      const portraitModeCheck = await evalJs(`(() => {
        const d = document.querySelector('[role="dialog"][aria-label="Board size and mode selector"]');
        if (!d) return { ok: false, reason: 'missing dialog' };
        const rect = d.getBoundingClientRect();
        const hit = document.elementFromPoint(Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2));
        const hitOk = Boolean(hit && d.contains(hit));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return {
          ok: rect.top >= 0 && rect.bottom <= window.innerHeight + 1 && hitOk,
          top: Math.round(rect.top),
          bottom: Math.round(rect.bottom),
          vh: window.innerHeight,
          hitOk,
        };
      })()`);
      if (!portraitModeCheck.ok) {
        throw new Error(`Portrait Mode selector clipped or unreachable: ${JSON.stringify(portraitModeCheck)}`);
      }
      await new Promise((r) => setTimeout(r, 200));

      // Verify Peak/Highscores mobile snapshot drawer renders above top nav & score controls (zero overlap)
      await evalJs(`document.querySelector('aside button[aria-expanded]')?.click()`);
      await new Promise((r) => setTimeout(r, 250));
      const portraitDrawerCheck = await evalJs(`(() => {
        const closeBtn = document.querySelector('button[aria-label="Close board snapshot drawer"]');
        const drawer = closeBtn ? closeBtn.closest('div.fixed') : null;
        if (!closeBtn || !drawer) return { ok: false, reason: 'missing drawer or close button' };
        const dr = drawer.getBoundingClientRect();
        const cr = closeBtn.getBoundingClientRect();
        const topHit = document.elementFromPoint(Math.round(dr.left + dr.width / 2), 24);
        const closeHit = document.elementFromPoint(Math.round(cr.left + cr.width / 2), Math.round(cr.top + cr.height / 2));
        const ok = Boolean(topHit && drawer.contains(topHit) && closeHit && drawer.contains(closeHit));
        closeBtn.click();
        return { ok, topHitInDrawer: Boolean(topHit && drawer.contains(topHit)), closeHitInDrawer: Boolean(closeHit && drawer.contains(closeHit)) };
      })()`);
      if (!portraitDrawerCheck.ok) {
        throw new Error(`Portrait Peak/Highscores drawer overlapped by top bar or controls: ${JSON.stringify(portraitDrawerCheck)}`);
      }
      await new Promise((r) => setTimeout(r, 200));

      // Exercise Global Highscores modal (confirming 5x5 + all modes tabs)
      await evalJs(`(() => {
        document.querySelector('button[aria-label="Global Highscores"]')?.click();
      })()`);
      await new Promise((r) => setTimeout(r, 500));

      const lbCheck = await evalJs(`(() => {
        const dialog = document.querySelector('[role="dialog"]');
        const text = dialog ? dialog.innerText : '';
        const closeBtn = dialog ? dialog.querySelector('button[aria-label^="Close"]') : null;
        const pressedTabs = dialog ? dialog.querySelectorAll('button[aria-pressed="true"]').length : 0;
        const result = {
          opened: Boolean(dialog),
          has5x5: text.includes('5×5 Board'),
          hasFibonacci: text.includes('Fibonacci'),
          hasPressedState: pressedTabs >= 2,
        };
        if (closeBtn) closeBtn.click();
        else window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return result;
      })()`);
      if (!lbCheck.opened || !lbCheck.has5x5 || !lbCheck.hasFibonacci || !lbCheck.hasPressedState) {
        throw new Error(`Leaderboard UI smoke failed: ${JSON.stringify(lbCheck)}`);
      }
      await new Promise((r) => setTimeout(r, 250));

      // Exercise Settings page navigation + Back to Game
      await evalJs(`(() => {
        document.querySelector('button[aria-label="Open Settings"]')?.click();
      })()`);
      await new Promise((r) => setTimeout(r, 500));

      const settingsCheck = await evalJs(`(() => {
        const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
        const gameplayTab = tabs.find((b) => b.textContent?.includes('Gameplay'));
        if (gameplayTab) gameplayTab.click();
        const backBtn = Array.from(document.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Back to Game')
        );
        const ok = Boolean(gameplayTab && backBtn);
        if (backBtn) backBtn.click();
        return ok;
      })()`);
      if (!settingsCheck) {
        throw new Error('Settings UI navigation smoke failed');
      }
      await new Promise((r) => setTimeout(r, 300));

      // Enable D-Pad via settings & switch to short landscape (667x375)
      await evalJs(`(() => {
        const raw = localStorage.getItem('2048_settings');
        const next = raw ? JSON.parse(raw) : {};
        next.showDPad = true;
        localStorage.setItem('2048_settings', JSON.stringify(next));
      })()`);

      await client.call('Emulation.setDeviceMetricsOverride', {
        width: 667,
        height: 375,
        deviceScaleFactor: 2,
        mobile: true,
      }, sessionId);
      await client.call('Page.reload', {}, sessionId);
      await new Promise((r) => setTimeout(r, 1400));

      const landscape = await evalJs(`(() => {
        const tray = document.querySelector('.board-tray-shell');
        const dpad = document.querySelector('[aria-label="On-screen directional pad"]');
        const dpadBtn = dpad ? dpad.querySelector('button') : null;
        const rect = tray ? tray.getBoundingClientRect() : null;
        return {
          trayWidth: tray ? Math.round(rect.width) : 0,
          trayCenterX: rect ? Math.round(rect.left + rect.width / 2) : 0,
          trayCenterY: rect ? Math.round(rect.top + rect.height / 2) : 0,
          dpadLeft: dpad ? Math.round(dpad.getBoundingClientRect().left) : 0,
          trayRight: tray ? Math.round(rect.right) : 0,
          dpadBtnHeight: dpadBtn ? Math.round(dpadBtn.getBoundingClientRect().height) : 0,
          overflowX: document.documentElement.scrollWidth - window.innerWidth,
        };
      })()`);

      if (landscape.trayWidth < 200) {
        throw new Error(`Short landscape board too small (${landscape.trayWidth}px)`);
      }
      if (landscape.dpadLeft < landscape.trayRight - 2) {
        throw new Error(`Landscape D-Pad did not dock beside board: ${JSON.stringify(landscape)}`);
      }
      if (landscape.dpadBtnHeight < 44) {
        throw new Error(`Landscape D-Pad button height <44px: ${landscape.dpadBtnHeight}px`);
      }
      if (landscape.overflowX > 1) {
        throw new Error(`Landscape horizontal overflow: ${landscape.overflowX}px`);
      }

      // Verify Header mode popover & More menu fit strictly inside short 375px landscape viewport without clipping
      await evalJs(`document.querySelector('button[aria-label="Choose board size and game mode"]')?.click()`);
      await new Promise((r) => setTimeout(r, 200));
      const modePopoverCheck = await evalJs(`(() => {
        const d = document.querySelector('[role="dialog"]');
        if (!d) return { opened: false, top: 0, bottom: 999 };
        const rect = d.getBoundingClientRect();
        const closeOk = true;
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return {
          opened: true,
          top: Math.round(rect.top),
          bottom: Math.round(rect.bottom),
          vh: window.innerHeight,
          closeOk,
        };
      })()`);
      if (!modePopoverCheck.opened || modePopoverCheck.top < 0 || modePopoverCheck.bottom > modePopoverCheck.vh + 1) {
        throw new Error(`Landscape mode selector clipped viewport: ${JSON.stringify(modePopoverCheck)}`);
      }
      await new Promise((r) => setTimeout(r, 150));

      await evalJs(`document.querySelector('button[aria-label="More options"]')?.click()`);
      await new Promise((r) => setTimeout(r, 200));
      const moreMenuCheck = await evalJs(`(() => {
        const m = document.querySelector('[role="menu"]');
        if (!m) return { opened: false, top: 0, bottom: 999 };
        const rect = m.getBoundingClientRect();
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return {
          opened: true,
          top: Math.round(rect.top),
          bottom: Math.round(rect.bottom),
          vh: window.innerHeight,
        };
      })()`);
      if (!moreMenuCheck.opened || moreMenuCheck.top < 0 || moreMenuCheck.bottom > moreMenuCheck.vh + 1) {
        throw new Error(`Landscape MoreMenu clipped viewport: ${JSON.stringify(moreMenuCheck)}`);
      }
      await new Promise((r) => setTimeout(r, 150));

      // Verify desktop (1280x800) Header mode options popover sits cleanly ABOVE the board via real elementFromPoint hit-testing
      await client.call('Emulation.setDeviceMetricsOverride', {
        width: 1280,
        height: 800,
        deviceScaleFactor: 1,
        mobile: false,
      }, sessionId);
      await new Promise((r) => setTimeout(r, 250));
      await evalJs(`document.querySelector('button[aria-label="Choose board size and game mode"]')?.click()`);
      await new Promise((r) => setTimeout(r, 200));
      const desktopModeOverlay = await evalJs(`(() => {
        const d = document.querySelector('[role="dialog"][aria-label="Board size and mode selector"]');
        const controls = document.querySelector('.game-main-controls');
        const board = document.querySelector('.game-main-board');
        if (!d || !controls || !board) return { ok: false, reason: 'missing elements' };
        const dr = d.getBoundingClientRect();
        const cr = controls.getBoundingClientRect();
        const br = board.getBoundingClientRect();
        const hitX = Math.round(dr.left + dr.width / 2);
        const hitY = Math.round(dr.top + dr.height / 2);
        const hitEl = document.elementFromPoint(hitX, hitY);
        const hitInsideDialog = Boolean(hitEl && d.contains(hitEl));
        const controlsOverlapBoard = cr.bottom > br.top + 1;
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return { ok: hitInsideDialog && !controlsOverlapBoard, hitInsideDialog, controlsOverlapBoard };
      })()`);
      if (!desktopModeOverlay.ok) {
        throw new Error(`Desktop mode options / board overlap failed: ${JSON.stringify(desktopModeOverlay)}`);
      }
      await client.call('Emulation.setDeviceMetricsOverride', {
        width: 667,
        height: 375,
        deviceScaleFactor: 2,
        mobile: true,
      }, sessionId);
      await new Promise((r) => setTimeout(r, 200));

      // Exercise real pointer swipe across the board center AND keyboard fallback
      const cx = landscape.trayCenterX;
      const cy = landscape.trayCenterY;
      await client.call('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x: cx + 45,
        y: cy,
        button: 'left',
        clickCount: 1,
      }, sessionId);
      await client.call('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: cx - 55,
        y: cy,
        button: 'left',
      }, sessionId);
      await client.call('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x: cx - 55,
        y: cy,
        button: 'left',
        clickCount: 1,
      }, sessionId);
      await new Promise((r) => setTimeout(r, 250));

      await evalJs(`(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      })()`);
      await new Promise((r) => setTimeout(r, 400));

      const moveCheck = await evalJs(`(() => {
        const movesNode = document.querySelector('[title="Moves played"] span');
        return Number(movesNode ? movesNode.textContent : '0');
      })()`);
      if (!(moveCheck >= 1)) {
        throw new Error(`Expected >= 1 move after swipe/keyboard input, got ${moveCheck}`);
      }

      if (runtimeErrors.length > 0) {
        throw new Error(`Runtime/console errors observed: ${runtimeErrors.join(' | ')}`);
      }

      console.log(
        `BROWSER_SMOKE_OK portrait=${JSON.stringify(portrait)} landscape=${JSON.stringify(landscape)} moves=${moveCheck}`
      );
    } finally {
      await client.close();
    }
  } finally {
    try {
      browser.kill('SIGKILL');
    } catch {
      // ignore
    }
    try {
      preview.kill('SIGKILL');
    } catch {
      // ignore
    }
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // ignore locked temp cleanup on Windows
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
