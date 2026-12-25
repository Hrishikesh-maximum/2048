import { spawn } from 'node:child_process';
import fs from 'node:fs';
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

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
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
      }
    });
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
    console.log('SKIP_BROWSER_SMOKE: No Chromium/Edge binary detected on PATH.');
    return;
  }

  const previewPort = 4179;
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

  const cdpPort = 9335;
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), '2048-cdp-'));
  const browser = spawn(
    browserPath,
    [
      '--headless=new',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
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
        return {
          trayWidth: tray ? Math.round(tray.getBoundingClientRect().width) : 0,
          dpadLeft: dpad ? Math.round(dpad.getBoundingClientRect().left) : 0,
          trayRight: tray ? Math.round(tray.getBoundingClientRect().right) : 0,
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

      // Send an ArrowLeft move via keyboard event and confirm move telemetry updates cleanly
      await evalJs(`(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      })()`);
      await new Promise((r) => setTimeout(r, 400));

      const moveCheck = await evalJs(`(() => {
        const movesNode = document.querySelector('[title="Moves played"] span');
        return Number(movesNode ? movesNode.textContent : '0');
      })()`);
      if (!(moveCheck >= 1)) {
        throw new Error(`Expected >= 1 move after keyboard input, got ${moveCheck}`);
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
