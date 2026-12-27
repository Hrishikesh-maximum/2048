import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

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

function checkVercelConfigSecurity() {
  const vercelPath = path.join(ROOT, 'vercel.json');
  const config = JSON.parse(fs.readFileSync(vercelPath, 'utf8'));
  const rootHeaderBlock = (config.headers || []).find((h) => h.source === '/(.*)');
  assert(Boolean(rootHeaderBlock), 'Missing root /(.*) headers block in vercel.json');

  const headerMap = new Map(
    (rootHeaderBlock.headers || []).map((h) => [String(h.key).toLowerCase(), String(h.value)])
  );
  const csp = headerMap.get('content-security-policy') || '';
  assert(csp.includes("default-src 'self'"), 'CSP missing default-src self');
  assert(csp.includes("'wasm-unsafe-eval'"), "CSP missing 'wasm-unsafe-eval' for WebAssembly");
  assert(!csp.includes("'unsafe-eval'"), "CSP must not enable 'unsafe-eval'");
  assert(csp.includes("frame-ancestors 'none'"), "CSP missing frame-ancestors 'none'");
  assert(csp.includes("object-src 'none'"), "CSP missing object-src 'none'");
  assert(csp.includes("form-action 'self'"), "CSP missing form-action 'self'");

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
  assert(bytes.length > 1024 && bytes.length < 32768, `Unexpected Wasm size: ${bytes.length} bytes`);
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

async function main() {
  const fnCount = checkVercelServerlessFunctionCap();
  checkVercelConfigSecurity();
  const wasmBytes = await checkWasmAndRustHygiene();
  checkDbSchemaAndSqlHygiene();
  checkFrontendAndRepoHygiene();
  console.log(`CI_SAFETY_OK functions=${fnCount} wasmBytes=${wasmBytes}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
