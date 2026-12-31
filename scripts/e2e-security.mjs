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

async function waitForHttp(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return res;
    } catch {
      // retry until Vite dev server listens
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.eventHandlers = new Set();
    this.closedError = null;
    this.opened = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', () => reject(new Error('CDP WebSocket error')), { once: true });
    });
    const rejectAllPending = (err) => {
      this.closedError = err;
      for (const [id, entry] of this.pending.entries()) {
        clearTimeout(entry.timer);
        this.pending.delete(id);
        entry.reject(err);
      }
    };
    this.ws.addEventListener('close', () => rejectAllPending(new Error('CDP WebSocket closed')));
    this.ws.addEventListener('error', () => rejectAllPending(new Error('CDP WebSocket error')));
    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const entry = this.pending.get(msg.id);
        clearTimeout(entry.timer);
        this.pending.delete(msg.id);
        if (msg.error) entry.reject(new Error(msg.error.message || 'CDP error'));
        else entry.resolve(msg.result);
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

  async call(method, params = {}, sessionId, timeoutMs = 15000) {
    await this.opened;
    if (this.closedError) throw this.closedError;
    if (this.ws.readyState >= WebSocket.CLOSING) {
      throw new Error('CDP WebSocket is not open');
    }
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) {
          reject(new Error(`CDP command timed out after ${timeoutMs}ms: ${method}`));
        }
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.ws.send(JSON.stringify(payload));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  async close() {
    this.ws.close();
  }
}

async function runHttpSecurityChecks(baseUrl) {
  const checks = [];

  const meRes = await fetch(`${baseUrl}/api/auth/me`);
  const meJson = await meRes.json();
  if (
    meRes.status !== 200 ||
    meJson.user !== null ||
    meRes.headers.get('x-frame-options') !== 'DENY' ||
    meRes.headers.get('x-content-type-options') !== 'nosniff'
  ) {
    throw new Error(`Unexpected /api/auth/me response: ${meRes.status} ${JSON.stringify(meJson)}`);
  }
  checks.push('me_ok');

  const csrfLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: JSON.stringify({ mode: 'login', email: 'a@gmail.com', password: 'password123' }),
  });
  if (csrfLogin.status !== 403) throw new Error(`CSRF login not 403: ${csrfLogin.status}`);
  checks.push('csrf_login_403');

  const fetchMetaCsrf = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: baseUrl,
      'Sec-Fetch-Site': 'cross-site',
    },
    body: JSON.stringify({ mode: 'login', email: 'a@gmail.com', password: 'password123' }),
  });
  if (fetchMetaCsrf.status !== 403) throw new Error(`Fetch-Metadata CSRF not 403: ${fetchMetaCsrf.status}`);
  checks.push('fetch_meta_403');

  const ctLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain', Origin: baseUrl },
    body: '{"mode":"login"}',
  });
  if (ctLogin.status !== 415) throw new Error(`Non-JSON login not 415: ${ctLogin.status}`);
  checks.push('nonjson_415');

  const bigRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({ email: 'a@gmail.com', pad: 'x'.repeat(20_000) }),
  });
  if (bigRes.status !== 413) throw new Error(`Oversized login body not 413: ${bigRes.status}`);
  checks.push('oversized_413');

  // Depth bomb (> depth 6) over a live HTTP socket must reject 400 immediately without hanging
  const depthBombRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({ a: { b: { c: { d: { e: { f: { g: { h: 1 } } } } } } } }),
    signal: AbortSignal.timeout(4000),
  });
  if (depthBombRes.status !== 400) throw new Error(`Depth bomb not 400: ${depthBombRes.status}`);
  checks.push('depth_bomb_400');

  const sqliScore = await fetch(
    `${baseUrl}/api/scores?gridSize=4&mode=${encodeURIComponent("classic' OR 1=1--")}`
  );
  if (sqliScore.status !== 400) throw new Error(`SQLi mode not 400: ${sqliScore.status}`);
  checks.push('sqli_scores_400');

  const unauthScore = await fetch(`${baseUrl}/api/scores`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({ gridSize: 4, mode: 'classic', score: 100, biggestTile: 32, moves: 10 }),
  });
  if (unauthScore.status !== 401) throw new Error(`Unauth POST /api/scores not 401: ${unauthScore.status}`);
  checks.push('unauth_scores_401');

  const csrfLogout = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Origin: 'https://evil.example' },
  });
  if (csrfLogout.status !== 403) throw new Error(`CSRF logout not 403: ${csrfLogout.status}`);
  checks.push('csrf_logout_403');

  const unauthProfile = await fetch(`${baseUrl}/api/profile`);
  if (unauthProfile.status !== 401) throw new Error(`Unauth GET /api/profile not 401: ${unauthProfile.status}`);
  checks.push('unauth_profile_401');

  const unauthStats = await fetch(`${baseUrl}/api/stats`);
  if (unauthStats.status !== 401) throw new Error(`Unauth GET /api/stats not 401: ${unauthStats.status}`);
  checks.push('unauth_stats_401');

  const unauthPatch = await fetch(`${baseUrl}/api/profile`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({ displayName: 'Attacker' }),
  });
  if (unauthPatch.status !== 401) throw new Error(`Unauth PATCH /api/profile not 401: ${unauthPatch.status}`);
  checks.push('unauth_profile_patch_401');

  const unauthDelete = await fetch(`${baseUrl}/api/profile`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({ confirmDelete: true }),
  });
  if (unauthDelete.status !== 401) throw new Error(`Unauth DELETE /api/profile not 401: ${unauthDelete.status}`);
  checks.push('unauth_profile_delete_401');

  return checks;
}

async function main() {
  const browserPath = findBrowserExecutable();
  const [devPort, cdpPort] = await getDistinctFreePorts(2);
  const baseUrl = `http://127.0.0.1:${devPort}`;
  const repoDir = process.cwd();
  const viteBin = path.resolve(repoDir, 'node_modules', 'vite', 'bin', 'vite.js');

  const server = spawn(
    process.execPath,
    [viteBin, '--host', '127.0.0.1', '--port', String(devPort), '--strictPort', '--bypass-lock'],
    { cwd: repoDir, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  let serverErr = '';
  server.stderr?.on('data', (chunk) => {
    serverErr += String(chunk);
  });

  if (!browserPath) {
    try {
      await waitForHttp(baseUrl);
      const httpChecks = await runHttpSecurityChecks(baseUrl);
      if (process.env.CI === 'true') {
        throw new Error('No Chromium/Chrome binary found for CI live E2E checks.');
      }
      console.log(`E2E_HTTP_ONLY_OK http=${JSON.stringify(httpChecks)}`);
      return;
    } finally {
      try {
        server.kill('SIGKILL');
      } catch {
        // ignore
      }
    }
  }

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), '2048-e2e-'));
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
      await waitForHttp(baseUrl);
    } catch (err) {
      throw new Error(`${err instanceof Error ? err.message : String(err)} ${serverErr}`.trim());
    }
    const httpChecks = await runHttpSecurityChecks(baseUrl);

    const versionRes = await waitForHttp(`http://127.0.0.1:${cdpPort}/json/version`);
    const versionJson = await versionRes.json();
    const client = new CdpClient(versionJson.webSocketDebuggerUrl);

    try {
      const { targetId } = await client.call('Target.createTarget', { url: baseUrl });
      const { sessionId } = await client.call('Target.attachToTarget', {
        targetId,
        flatten: true,
      });
      await client.call('Page.enable', {}, sessionId);
      await client.call('Runtime.enable', {}, sessionId);

      const pageErrors = [];
      client.onEvent((msg) => {
        if (msg.method === 'Runtime.exceptionThrown') {
          pageErrors.push(
            msg.params?.exceptionDetails?.exception?.description ||
              msg.params?.exceptionDetails?.text ||
              'Runtime exception'
          );
        }
      });

      await client.call(
        'Emulation.setDeviceMetricsOverride',
        { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false },
        sessionId
      );
      await client.call('Page.navigate', { url: baseUrl }, sessionId);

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

      const waitForExpr = async (expression, timeoutMs = 5000) => {
        const start = Date.now();
        while (Date.now() - start < timeoutMs) {
          const val = await evalJs(expression);
          if (val) return val;
          await new Promise((r) => setTimeout(r, 80));
        }
        return null;
      };

      const appReady = await waitForExpr(
        `Boolean(document.querySelector('button[aria-label="Choose board size and game mode"]'))`,
        10000
      );
      if (!appReady) throw new Error('Application failed to render board selector within timeout');

      // Switch to 5x5 Arcade, play directional moves, test Hammer+Esc, Freeze+Undo
      await evalJs(`document.querySelector('button[aria-label="Choose board size and game mode"]')?.click()`);
      const sizeSwitchOk = await waitForExpr(`(() => {
        const grid5Btn = Array.from(document.querySelectorAll('[role="dialog"] button')).find((b) =>
          b.textContent?.trim() === '5×5'
        );
        if (!grid5Btn) return false;
        grid5Btn.click();
        return true;
      })()`);
      if (!sizeSwitchOk) throw new Error('Failed switching to 5x5');
      await new Promise((r) => setTimeout(r, 150));

      await evalJs(`document.querySelector('button[aria-label="Choose board size and game mode"]')?.click()`);
      const modeSwitchOk = await waitForExpr(`(() => {
        const arcadeBtn = Array.from(document.querySelectorAll('[role="dialog"] button')).find((b) =>
          b.textContent?.includes('Arcade')
        );
        if (!arcadeBtn) return false;
        arcadeBtn.click();
        return true;
      })()`);
      if (!modeSwitchOk) throw new Error('Failed switching to Arcade');
      await new Promise((r) => setTimeout(r, 250));

      for (const k of ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp']) {
        await evalJs(
          `window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true }))`
        );
        await new Promise((r) => setTimeout(r, 200));
      }

      await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true }))`);
      const hammerArmed = await waitForExpr(
        `document.body.innerText.includes('Tap tile to smash')`
      );
      if (!hammerArmed) throw new Error('Arcade Hammer armed banner did not appear');

      await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      const hammerDisarmed = await waitForExpr(
        `!document.body.innerText.includes('Tap tile to smash')`
      );
      if (!hammerDisarmed) throw new Error('Escape did not disarm Arcade Hammer banner');

      await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true }))`);
      const freezeArmed = await waitForExpr(`document.body.innerText.includes('Spawn shield')`);
      if (!freezeArmed) throw new Error('Arcade Freeze shield did not activate');

      await evalJs(
        `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))`
      );
      await new Promise((r) => setTimeout(r, 250));
      const freezeUndone = await evalJs(`!document.body.innerText.includes('Spawn shield')`);
      if (!freezeUndone) throw new Error('Undo after Freeze did not revert spawn shield');

      // Open Replay (R), verify keyboard tab navigation + Mistake Review Web Worker completion
      await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }))`);
      const replayTabsReady = await waitForExpr(
        `Boolean(document.querySelector('#replay-tab-replay') && document.querySelector('#replay-tab-mistakes'))`
      );
      if (!replayTabsReady) throw new Error('Replay modal failed to render tabs');

      await evalJs(`(() => {
        const tablist = document.querySelector('[role="tablist"]');
        const replayTab = document.querySelector('#replay-tab-replay');
        replayTab?.focus();
        tablist?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      })()`);
      const tabNavOk = await waitForExpr(
        `document.querySelector('#replay-tab-mistakes')?.getAttribute('aria-selected') === 'true'`
      );
      if (!tabNavOk) throw new Error('Replay modal ARIA keyboard tab navigation failed');

      const mistakeDone = await waitForExpr(`(() => {
        const dialog = document.querySelector('[role="dialog"]');
        const txt = dialog ? dialog.innerText : '';
        return (
          txt.includes('Mistake Review (') ||
          txt.includes('Clean run') ||
          txt.includes('AI preferred')
        );
      })()`);
      if (!mistakeDone) throw new Error('Worker Mistake Review failed to complete');
      await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      await new Promise((r) => setTimeout(r, 200));

      // StatsModal aria-pressed verification
      await evalJs(`document.querySelector('button[aria-label="More options"]')?.click()`);
      await new Promise((r) => setTimeout(r, 200));
      await evalJs(`(() => {
        const statsItem = Array.from(document.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Statistics')
        );
        statsItem?.click();
      })()`);
      const statsOk = await waitForExpr(
        `(document.querySelector('[role="dialog"]')?.querySelectorAll('button[aria-pressed="true"]').length || 0) === 2`
      );
      if (!statsOk) throw new Error('StatsModal aria-pressed check failed');
      await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      await new Promise((r) => setTimeout(r, 200));

      // Login UI + Sign Up tab check
      await evalJs(`(() => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) =>
          b.textContent?.trim() === 'Sign in'
        );
        btn?.click();
      })()`);
      const loginUiOk = await waitForExpr(`(() => {
        const input = document.querySelector('#gmail-input');
        const pw = document.querySelector('#password-input');
        const signupTab = Array.from(document.querySelectorAll('[role="tab"]')).find((b) =>
          b.textContent?.includes('Sign Up')
        );
        if (signupTab) signupTab.click();
        return Boolean(input && pw && signupTab);
      })()`);
      if (!loginUiOk) throw new Error('Login UI smoke check failed');

      if (pageErrors.length > 0) {
        throw new Error(`Browser uncaught exceptions: ${pageErrors.join(' | ')}`);
      }

      console.log(
        `E2E_SECURITY_OK http=${JSON.stringify(httpChecks)} arcade5x5=ok freezeUndo=ok workerMistakeReview=ok statsAria=ok loginUi=ok`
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
      server.kill('SIGKILL');
    } catch {
      // ignore
    }
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // ignore cleanup locks on Windows
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
