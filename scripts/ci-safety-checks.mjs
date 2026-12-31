import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();

function assert(condition, message) {
  if (!condition) {
    throw new Error(`SAFETY_CHECK_FAILED: ${message}`);
  }
}

function walkFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

function checkVercelServerlessFunctionCap() {
  const apiDir = path.join(ROOT, 'api');
  const allApiFiles = walkFiles(apiDir).map((f) => path.relative(ROOT, f).replace(/\\/g, '/'));
  const deployedFunctions = allApiFiles.filter((rel) => {
    const segments = rel.split('/');
    const hasUnderscoreSegment = segments.some((s) => s.startsWith('_'));
    const isHandlerExt = /\.(?:ts|tsx|js|mjs|cjs)$/.test(rel) && !rel.endsWith('.d.ts');
    return !hasUnderscoreSegment && isHandlerExt;
  });

  const strayTests = deployedFunctions.filter((rel) => /\.(?:test|spec)\./.test(rel));
  assert(
    strayTests.length === 0,
    `Test files outside _-prefixed api folders would be deployed as Vercel functions: ${strayTests.join(', ')}`
  );
  assert(
    deployedFunctions.length <= 12,
    `Vercel Hobby plan cap exceeded: found ${deployedFunctions.length} deployed functions (${deployedFunctions.join(', ')})`
  );
  assert(deployedFunctions.length === 9, `Expected 9 API endpoints, found ${deployedFunctions.length}`);
  return deployedFunctions.length;
}

function parseCspDirectives(csp) {
  const directives = new Map();
  for (const rawPart of csp.split(';')) {
    const trimmed = rawPart.trim();
    if (!trimmed) continue;
    const tokens = trimmed.split(/\s+/);
    const name = tokens[0].toLowerCase();
    if (!directives.has(name)) {
      directives.set(name, tokens.slice(1));
    }
  }
  return directives;
}

function validateCspPolicy(csp) {
  const directives = parseCspDirectives(csp);
  const defaultTokens = directives.get('default-src') ?? [];
  const effectiveScriptTokens = directives.get('script-src') ?? defaultTokens;

  assert(defaultTokens.includes("'self'"), "CSP default-src missing 'self'");
  assert(
    effectiveScriptTokens.includes("'wasm-unsafe-eval'"),
    "CSP effective script directive missing 'wasm-unsafe-eval' for WebAssembly"
  );
  assert(
    !effectiveScriptTokens.includes("'unsafe-eval'"),
    "CSP effective script directive must not enable 'unsafe-eval'"
  );
  assert(
    (directives.get('frame-ancestors') ?? []).includes("'none'"),
    "CSP frame-ancestors missing 'none'"
  );
  assert(
    (directives.get('object-src') ?? []).includes("'none'"),
    "CSP object-src missing 'none'"
  );
  assert(
    (directives.get('form-action') ?? []).includes("'self'"),
    "CSP form-action missing 'self'"
  );
}

function checkVercelConfigSecurity() {
  const vercelPath = path.join(ROOT, 'vercel.json');
  const config = JSON.parse(fs.readFileSync(vercelPath, 'utf8'));
  const rootHeaderBlock = (config.headers || []).find((h) => h.source === '/(.*)');
  assert(Boolean(rootHeaderBlock), 'Missing root /(.*) headers block in vercel.json');

  const headerMap = new Map(
    (rootHeaderBlock.headers || []).map((h) => [String(h.key).toLowerCase(), String(h.value)])
  );
  const csp = headerMap.get('content-security-policy') || '';
  validateCspPolicy(csp);

  // Self-test negative CSP cases: token only in another directive or masked by script-src without wasm-unsafe-eval
  for (const invalidCsp of [
    "default-src 'self'; script-src 'self'; style-src 'self' 'wasm-unsafe-eval'; frame-ancestors 'none'; object-src 'none'; form-action 'self'",
    "default-src 'self' 'wasm-unsafe-eval'; script-src 'self'; frame-ancestors 'none'; object-src 'none'; form-action 'self'",
  ]) {
    let rejected = false;
    try {
      validateCspPolicy(invalidCsp);
    } catch {
      rejected = true;
    }
    assert(rejected, `CSP validator failed to reject invalid policy: ${invalidCsp}`);
  }

  assert(headerMap.get('x-content-type-options') === 'nosniff', 'Missing X-Content-Type-Options: nosniff');
  assert(headerMap.get('x-frame-options') === 'DENY', 'Missing X-Frame-Options: DENY');
  assert(Boolean(headerMap.get('strict-transport-security')), 'Missing Strict-Transport-Security header');
  assert(Boolean(headerMap.get('referrer-policy')), 'Missing Referrer-Policy header');

  const spaRewrite = (config.rewrites || []).find((r) => r.destination === '/index.html');
  assert(Boolean(spaRewrite), 'Missing SPA rewrite to /index.html in vercel.json');
}

async function checkWasmAndRustHygiene() {
  const cargoToml = fs.readFileSync(path.join(ROOT, 'rust', 'engine', 'Cargo.toml'), 'utf8');
  assert(!/^\s*\[dependencies\]\s*$/m.test(cargoToml), 'rust/engine/Cargo.toml must stay dependency-free');

  const rustLib = fs.readFileSync(path.join(ROOT, 'rust', 'engine', 'src', 'lib.rs'), 'utf8');
  assert(
    rustLib.includes('#![cfg_attr(target_arch = "wasm32", no_std)]'),
    'rust/engine/src/lib.rs must preserve no_std wasm attribute'
  );

  const wasmPath = path.join(ROOT, 'src', 'wasm', 'game2048_engine.wasm');
  const bytes = fs.readFileSync(wasmPath);
  assert(bytes.length > 1024 && bytes.length < 24576, `Unexpected Wasm size: ${bytes.length} bytes`);
  assert(WebAssembly.validate(bytes), 'src/wasm/game2048_engine.wasm failed WebAssembly.validate');

  const { instance } = await WebAssembly.instantiate(bytes, {});
  const requiredExports = [
    'memory',
    'wasm_in_values_ptr',
    'wasm_in_rows_ptr',
    'wasm_in_cols_ptr',
    'wasm_in_flags_ptr',
    'wasm_out_values_ptr',
    'wasm_out_rows_ptr',
    'wasm_out_cols_ptr',
    'wasm_out_prev_rows_ptr',
    'wasm_out_prev_cols_ptr',
    'wasm_out_flags_ptr',
    'wasm_out_src_index_ptr',
    'wasm_out_meta_ptr',
    'wasm_cand_dirs_ptr',
    'wasm_cand_scores_ptr',
    'wasm_can_make_any_move',
    'wasm_move_board',
    'wasm_score_candidates',
  ];
  for (const name of requiredExports) {
    assert(name in instance.exports, `Missing Wasm export: ${name}`);
  }
  return bytes.length;
}

function checkDbSchemaAndSqlHygiene() {
  const schema = fs.readFileSync(path.join(ROOT, 'db', 'schema.sql'), 'utf8');
  for (const table of [
    'users',
    'highscores',
    'classic_scores',
    'daily_scores',
    'player_stats',
    'user_profiles',
    'mode_scores',
  ]) {
    assert(
      new RegExp(`CREATE TABLE IF NOT EXISTS\\s+${table}\\b`).test(schema),
      `Missing ${table} DDL in db/schema.sql`
    );
  }
  assert(schema.includes('duration_seconds'), 'mode_scores missing duration_seconds in db/schema.sql');

  const runtimeApiFiles = walkFiles(path.join(ROOT, 'api'))
    .map((f) => path.relative(ROOT, f).replace(/\\/g, '/'))
    .filter((rel) => rel.endsWith('.ts') && !rel.includes('/_tests/') && !rel.endsWith('.test.ts'));

  for (const rel of runtimeApiFiles) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    // Allowlist only the two static table selectors (`${table}` / `${scoresTable}`) if present; forbid body/req interpolation
    assert(
      !/\.(?:execute|query)\s*(?:<[^>]+>)?\s*\(\s*`[^`]*\$\{[^}]*(?:req\.|body\.|query|params|user\.|session\.|email)/s.test(
        src
      ),
      `Potential unparameterized SQL interpolation detected in ${rel}`
    );
  }
}

function checkFrontendAndRepoHygiene() {
  const tscBin = path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
  const shown = execFileSync(process.execPath, [tscBin, '--showConfig', '-p', 'tsconfig.app.json'], {
    encoding: 'utf8',
  });
  const tsconfigApp = JSON.parse(shown);
  assert(tsconfigApp.compilerOptions?.strict === true, 'tsconfig.app.json must enforce strict: true');
  assert(
    Array.isArray(tsconfigApp.compilerOptions?.types) &&
      tsconfigApp.compilerOptions.types.length === 1 &&
      tsconfigApp.compilerOptions.types[0] === 'vite/client',
    'tsconfig.app.json must limit ambient types strictly to ["vite/client"]'
  );

  const swSrc = fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf8');
  assert(swSrc.includes('__SW_CACHE_VERSION__'), 'public/sw.js missing __SW_CACHE_VERSION__ placeholder');
  assert(swSrc.includes("response.type === 'basic'"), 'public/sw.js must restrict cache storage to same-origin basic responses');
  for (const asset of ['/theme-init.js', '/favicon.ico', '/icon-192.png', '/icon-512.png']) {
    assert(swSrc.includes(asset), `public/sw.js SHELL_ASSETS missing ${asset}`);
  }

  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert(
    indexHtml.includes('<script src="/theme-init.js"></script>'),
    'index.html missing external /theme-init.js script'
  );
  assert(
    indexHtml.includes('href="/icon-192.png"'),
    'index.html missing apple-touch-icon /icon-192.png'
  );
  assert(
    indexHtml.includes('property="og:image"') && indexHtml.includes('/og-image.jpg'),
    'index.html missing og:image link preview metadata'
  );
  assert(
    indexHtml.includes('name="twitter:image"') && indexHtml.includes('/og-image.jpg'),
    'index.html missing twitter:image link preview metadata'
  );
  assert(
    !/<script(?![^>]*\bsrc=)[^>]*>/i.test(indexHtml),
    'index.html must not contain inline <script> tags under strict CSP'
  );

  const themeInitPath = path.join(ROOT, 'public', 'theme-init.js');
  assert(fs.existsSync(themeInitPath), 'Missing public/theme-init.js');
  const themeInitSrc = fs.readFileSync(themeInitPath, 'utf8');
  assert(themeInitSrc.length > 0 && themeInitSrc.length <= 4096, 'Unexpected public/theme-init.js size');
  assert(
    !/\b(?:eval|Function|innerHTML)\b/.test(themeInitSrc),
    'public/theme-init.js must stay free of eval, Function, or innerHTML'
  );

  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const iconName of ['icon-192.png', 'icon-512.png']) {
    const iconPath = path.join(ROOT, 'public', iconName);
    assert(fs.existsSync(iconPath), `Missing public/${iconName}`);
    const iconHead = fs.readFileSync(iconPath).subarray(0, 8);
    assert(iconHead.equals(pngMagic), `Invalid PNG signature in public/${iconName}`);
  }

  const icoPath = path.join(ROOT, 'public', 'favicon.ico');
  assert(fs.existsSync(icoPath), 'Missing public/favicon.ico');
  const icoHead = fs.readFileSync(icoPath).subarray(0, 4);
  assert(icoHead.equals(Buffer.from([0x00, 0x00, 0x01, 0x00])), 'Invalid ICO header in public/favicon.ico');

  const ogImgPath = path.join(ROOT, 'public', 'og-image.jpg');
  assert(fs.existsSync(ogImgPath), 'Missing public/og-image.jpg');
  const ogImg = fs.readFileSync(ogImgPath);
  assert(
    ogImg.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
    'Invalid JPEG signature in public/og-image.jpg'
  );
  assert(
    ogImg.length <= 300 * 1024,
    `public/og-image.jpg (${ogImg.length} bytes) exceeds 300 KiB WhatsApp/messaging preview cap`
  );

  const manifest = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'public', 'manifest.webmanifest'), 'utf8')
  );
  const iconSrcs = (manifest.icons || []).map((i) => i.src);
  assert(iconSrcs.includes('/icon-192.png'), 'manifest.webmanifest missing /icon-192.png');
  assert(iconSrcs.includes('/icon-512.png'), 'manifest.webmanifest missing /icon-512.png');

  const testsTsconfig = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'tsconfig.tests.json'), 'utf8')
  );
  assert(
    testsTsconfig.compilerOptions?.strict === true,
    'tsconfig.tests.json must enforce strict: true'
  );

  const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
  assert(/^\.env$/m.test(gitignore), '.gitignore must ignore .env');

  if (fs.existsSync(path.join(ROOT, '.git'))) {
    const tracked = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
      .split(/\r?\n/)
      .filter(Boolean);
    const forbiddenTracked = tracked.filter(
      (f) =>
        (/(?:^|\/)\.env(?:\..+)?$/.test(f) && f !== '.env.example') ||
        /\.(?:pem|p12|pfx|key)$/.test(f)
    );
    assert(
      forbiddenTracked.length === 0,
      `Sensitive files tracked in git: ${forbiddenTracked.join(', ')}`
    );
  }
}

function checkDistBundles() {
  const distDir = path.join(ROOT, 'dist');
  assert(fs.existsSync(distDir), 'Missing dist directory; run npm run build first');

  for (const reqFile of ['index.html', 'theme-init.js', 'favicon.ico', 'icon-192.png', 'icon-512.png', 'og-image.jpg', 'manifest.webmanifest', 'sw.js']) {
    assert(fs.existsSync(path.join(distDir, reqFile)), `Missing built dist/${reqFile}`);
  }

  const distHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  assert(
    !/<script(?![^>]*\bsrc=)[^>]*>/i.test(distHtml),
    'Built dist/index.html contains forbidden inline <script>'
  );
  assert(
    distHtml.includes('<script src="/theme-init.js"></script>'),
    'Built dist/index.html missing /theme-init.js'
  );

  const distSw = fs.readFileSync(path.join(distDir, 'sw.js'), 'utf8');
  assert(
    !distSw.includes('__SW_CACHE_VERSION__'),
    'Built dist/sw.js still contains unreplaced __SW_CACHE_VERSION__ placeholder'
  );
  assert(distSw.includes('/theme-init.js'), 'Built dist/sw.js missing /theme-init.js');

  const assetsDir = path.join(distDir, 'assets');
  const assetFiles = fs.readdirSync(assetsDir);

  const entryJsMatch = distHtml.match(/src="\/assets\/(index-[^"]+\.js)"/);
  assert(Boolean(entryJsMatch), 'Could not locate entry JS bundle in dist/index.html');
  const entryJsBuf = fs.readFileSync(path.join(assetsDir, entryJsMatch[1]));
  const entryJsGzip = zlib.gzipSync(entryJsBuf).length;
  assert(
    entryJsGzip <= 135 * 1024,
    `Entry JS gzip budget exceeded: ${entryJsGzip} bytes > ${135 * 1024} bytes (${entryJsMatch[1]})`
  );

  const entryCssMatch = distHtml.match(/href="\/assets\/(index-[^"]+\.css)"/);
  assert(Boolean(entryCssMatch), 'Could not locate entry CSS bundle in dist/index.html');
  const entryCssBuf = fs.readFileSync(path.join(assetsDir, entryCssMatch[1]));
  const entryCssGzip = zlib.gzipSync(entryCssBuf).length;
  assert(
    entryCssGzip <= 16 * 1024,
    `Entry CSS gzip budget exceeded: ${entryCssGzip} bytes > ${16 * 1024} bytes (${entryCssMatch[1]})`
  );

  const wasmFile = assetFiles.find((f) => f.endsWith('.wasm'));
  assert(Boolean(wasmFile), 'Missing .wasm asset in dist/assets');
  const wasmSize = fs.statSync(path.join(assetsDir, wasmFile)).size;
  assert(wasmSize <= 24 * 1024, `Built .wasm exceeds 24 KiB budget: ${wasmSize} bytes`);

  for (const lazyPrefix of ['SettingsPage-', 'GmailLoginPage-', 'LeaderboardModal-', 'Modals-']) {
    assert(
      assetFiles.some((f) => f.startsWith(lazyPrefix) && f.endsWith('.js')),
      `Expected split lazy chunk starting with ${lazyPrefix} in dist/assets`
    );
  }

  return { entryJsGzip, entryCssGzip, wasmSize };
}

async function main() {
  const fnCount = checkVercelServerlessFunctionCap();
  checkVercelConfigSecurity();
  const wasmBytes = await checkWasmAndRustHygiene();
  checkDbSchemaAndSqlHygiene();
  checkFrontendAndRepoHygiene();
  if (process.argv.includes('--dist')) {
    const distStats = checkDistBundles();
    console.log(
      `CI_DIST_SAFETY_OK functions=${fnCount} wasmBytes=${wasmBytes} entryJsGzip=${distStats.entryJsGzip} entryCssGzip=${distStats.entryCssGzip}`
    );
    return;
  }
  console.log(`CI_SAFETY_OK functions=${fnCount} wasmBytes=${wasmBytes}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
