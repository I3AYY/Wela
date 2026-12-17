#!/usr/bin/env node
/**
 * Wela v1.1.0 — Automated Syntax, GAS Scope, 32-Action Contract,
 * Zero-Secret Hygiene, SemVer/Schema Sync & PWA Asset Verifier
 *
 * Usage: node tests/verifySyntaxAndContract.js
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');

const EXPECTED_GAS_FILES = [
  'gas/00_Config.gs',
  'gas/01_Setup.gs',
  'gas/02_Utils_Cache.gs',
  'gas/03_Auth_Security.gs',
  'gas/04_QueueEngine.gs',
  'gas/05_Holidays_Triggers.gs',
  'gas/06_Notifications.gs',
  'gas/07_Handlers_Core.gs',
  'gas/08_Handlers_Admin.gs',
  'gas/09_Main.gs',
];

const CANONICAL_ACTIONS = [
  'system.status',
  'system.bootstrapOrg',
  'auth.requestOtp',
  'auth.register',
  'auth.loginPassword',
  'auth.loginOtp',
  'auth.resetPassword',
  'auth.me',
  'profile.update',
  'profile.uploadAvatar',
  'avatars.getBatch',
  'calendar.getMonth',
  'bookings.preview',
  'bookings.create',
  'bookings.update',
  'bookings.cancel',
  'notifications.list',
  'notifications.markRead',
  'dashboard.getStats',
  'audit.list',
  'quota.get',
  'quota.save',
  'admin.users.list',
  'admin.users.update',
  'admin.users.resetPassword',
  'admin.departments.save',
  'admin.categories.save',
  'admin.holidays.save',
  'admin.holidays.syncNow',
  'admin.settings.get',
  'admin.settings.save',
  'admin.settings.testNotify',
];

const EXPECTED_PNG_DIMENSIONS = {
  'assets/icons/icon-192.png': { width: 192, height: 192 },
  'assets/icons/icon-512.png': { width: 512, height: 512 },
  'assets/icons/maskable-icon-512.png': { width: 512, height: 512 },
  'assets/icons/apple-touch-icon.png': { width: 180, height: 180 },
};

const ACTION_NAMESPACE_REGEX =
  /['"`]((?:system|auth|profile|avatars|calendar|bookings|notifications|dashboard|audit|quota|admin)\.[a-zA-Z0-9_.]+)['"`]/g;

const failures = [];
const warnings = [];
let passCount = 0;

function pass(section, msg) {
  passCount++;
  console.log(`  [PASS] (${section}) ${msg}`);
}

function fail(section, msg) {
  failures.push({ section, msg });
  console.error(`  [FAIL] (${section}) ${msg}`);
}

function warn(section, msg) {
  warnings.push({ section, msg });
  console.warn(`  [WARN] (${section}) ${msg}`);
}

function rel(filePath) {
  return path.relative(ROOT, filePath).split(path.sep).join('/');
}

function abs(relPath) {
  return path.join(ROOT, ...relPath.split('/'));
}

function walkFiles(dir, filterFn, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, filterFn, acc);
    } else if (!filterFn || filterFn(full)) {
      acc.push(full);
    }
  }
  return acc;
}

function readText(relPath) {
  return fs.readFileSync(abs(relPath), 'utf8');
}

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buf.length < 24 || !buf.subarray(0, 8).equals(sig)) {
    return null;
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bytes: buf.length,
  };
}

/**
 * Strip comments and string literals while keeping newlines and braces so we can
 * accurately detect top-level declarations (depth 0) in GAS files.
 */
function stripCommentsAndStrings(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];
    // Line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      continue;
    }
    // Strings
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      out += quote;
      i++;
      while (i < n) {
        if (src[i] === '\\') {
          i += 2;
          continue;
        }
        if (src[i] === '\n') out += '\n';
        if (src[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      out += quote;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function extractTopLevelGasDecls(src) {
  const clean = stripCommentsAndStrings(src);
  const decls = [];
  let depth = 0;
  const lines = clean.split('\n');
  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    const trimmed = line.trim();
    if (depth === 0) {
      const fnMatch = trimmed.match(/^(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/);
      if (fnMatch) {
        decls.push({ kind: 'function', name: fnMatch[1], line: lineIdx + 1 });
      }
      const varMatch = trimmed.match(/^(var|let|const)\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/);
      if (varMatch) {
        decls.push({ kind: varMatch[1], name: varMatch[2], line: lineIdx + 1 });
      }
      const classMatch = trimmed.match(/^class\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/);
      if (classMatch) {
        decls.push({ kind: 'class', name: classMatch[1], line: lineIdx + 1 });
      }
    }
    for (const ch of line) {
      if (ch === '{') depth++;
      else if (ch === '}') depth = Math.max(0, depth - 1);
    }
  }
  return decls;
}

function checkEsmSyntax(filePath) {
  const code = fs.readFileSync(filePath, 'utf8');
  execFileSync(process.execPath, ['--input-type=module', '--check'], {
    input: code,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

// ---------------------------------------------------------------------------
// 1. JSON Validity Check
// ---------------------------------------------------------------------------
console.log('\n[1/7] Checking JSON files (VERSION.json, manifest.json)...');
let versionJson = null;
let manifestJson = null;

for (const jsonRel of ['VERSION.json', 'manifest.json']) {
  const p = abs(jsonRel);
  if (!fs.existsSync(p)) {
    fail('JSON', `Missing required file: ${jsonRel}`);
    continue;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (jsonRel === 'VERSION.json') versionJson = parsed;
    if (jsonRel === 'manifest.json') manifestJson = parsed;
    pass('JSON', `${jsonRel} is valid JSON`);
  } catch (err) {
    fail('JSON', `${jsonRel} invalid JSON: ${err.message}`);
  }
}

if (versionJson) {
  for (const field of ['name', 'version', 'schemaVersion', 'minCalendarDate', 'releasedAt']) {
    if (versionJson[field] === undefined || versionJson[field] === '') {
      fail('JSON', `VERSION.json missing required field "${field}"`);
    }
  }
  if (versionJson.minCalendarDate !== '2027-01-01') {
    fail('JSON', `VERSION.json minCalendarDate must be "2027-01-01" (found "${versionJson.minCalendarDate}")`);
  }
}

// ---------------------------------------------------------------------------
// 2. JS Syntax Check (gas/*.gs, sw.js, js/**/*.js)
// ---------------------------------------------------------------------------
console.log('\n[2/7] Checking JS syntax across gas/*.gs, sw.js, and js/**/*.js...');

const gasFilesOnDisk = walkFiles(abs('gas'), (f) => f.endsWith('.gs')).map(rel).sort();
for (const expectedGas of EXPECTED_GAS_FILES) {
  if (!fs.existsSync(abs(expectedGas))) {
    fail('SYNTAX', `Missing expected GAS file: ${expectedGas}`);
  }
}
for (const gasRel of gasFilesOnDisk) {
  const src = readText(gasRel);
  try {
    new vm.Script(src, { filename: gasRel });
    pass('SYNTAX', `${gasRel} parses cleanly`);
  } catch (err) {
    fail('SYNTAX', `${gasRel} syntax error: ${err.message}`);
  }
  if (/^\s*(?:export|import)\s+/m.test(stripCommentsAndStrings(src))) {
    fail('SYNTAX', `${gasRel} contains ES module import/export syntax (unsupported in GAS V8)`);
  }
}

if (fs.existsSync(abs('sw.js'))) {
  try {
    new vm.Script(readText('sw.js'), { filename: 'sw.js' });
    pass('SYNTAX', 'sw.js parses cleanly');
  } catch (err) {
    fail('SYNTAX', `sw.js syntax error: ${err.message}`);
  }
} else {
  fail('SYNTAX', 'Missing sw.js');
}

const jsFiles = walkFiles(abs('js'), (f) => f.endsWith('.js')).map(rel).sort();
if (jsFiles.length === 0) {
  fail('SYNTAX', 'No frontend JS files found under js/');
}
for (const jsRel of jsFiles) {
  try {
    checkEsmSyntax(abs(jsRel));
    pass('SYNTAX', `${jsRel} valid ES module syntax`);
  } catch (err) {
    const stderr = err.stderr ? err.stderr.toString().trim() : err.message;
    fail('SYNTAX', `${jsRel} syntax error: ${stderr}`);
  }
}

// ---------------------------------------------------------------------------
// 3. GAS Global-Scope Collision Check
// ---------------------------------------------------------------------------
console.log('\n[3/7] Checking GAS global-scope concatenation & symbol collisions...');

if (EXPECTED_GAS_FILES.every((f) => fs.existsSync(abs(f)))) {
  const combinedSource = EXPECTED_GAS_FILES.map(
    (f) => `\n/* ===== ${f} ===== */\n${readText(f)}\n`
  ).join('\n');

  try {
    new vm.Script(combinedSource, { filename: 'gas_combined.gs' });
    pass('GAS-SCOPE', 'Concatenated gas/00_Config.gs..09_Main.gs parses with zero errors');
  } catch (err) {
    fail('GAS-SCOPE', `Concatenated GAS parse error: ${err.message}`);
  }

  const seenSymbols = new Map();
  let collisions = 0;
  let topLevelBlockScoped = 0;
  for (const gasRel of EXPECTED_GAS_FILES) {
    const decls = extractTopLevelGasDecls(readText(gasRel));
    for (const d of decls) {
      if (d.kind === 'const' || d.kind === 'let') {
        fail(
          'GAS-SCOPE',
          `Forbidden top-level "${d.kind} ${d.name}" in ${gasRel}:${d.line} (GAS V8 cross-file globals must strictly use "var" or "function")`
        );
        topLevelBlockScoped++;
      }
      if (seenSymbols.has(d.name)) {
        const prev = seenSymbols.get(d.name);
        fail(
          'GAS-SCOPE',
          `Duplicate global declaration "${d.name}" in ${gasRel}:${d.line} (already declared in ${prev.file}:${prev.line})`
        );
        collisions++;
      } else {
        seenSymbols.set(d.name, { file: gasRel, line: d.line, kind: d.kind });
      }
    }
  }
  if (topLevelBlockScoped === 0) {
    pass('GAS-SCOPE', 'Zero top-level const/let declarations across all 10 GAS files (strict var/function global scope)');
  }
  if (collisions === 0) {
    pass('GAS-SCOPE', `Zero colliding top-level declarations across all 10 GAS files (${seenSymbols.size} unique symbols)`);
  }
}

// ---------------------------------------------------------------------------
// 4. 100% 32-Action API Contract Check
// ---------------------------------------------------------------------------
console.log('\n[4/7] Checking 32-Action RPC Contract (gas/09_Main.gs <-> js/mockApi.js <-> Frontend)...');

const canonicalSet = new Set(CANONICAL_ACTIONS);

function extractActionsFromFile(relPath) {
  if (!fs.existsSync(abs(relPath))) return null;
  const clean = stripCommentsAndStrings(readText(relPath));
  // Use original text (with comments stripped, strings intact)
  const raw = readText(relPath)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
  const found = new Set();
  let m;
  ACTION_NAMESPACE_REGEX.lastIndex = 0;
  while ((m = ACTION_NAMESPACE_REGEX.exec(raw)) !== null) {
    found.add(m[1]);
  }
  void clean;
  return found;
}

const gasMainActions = extractActionsFromFile('gas/09_Main.gs');
if (!gasMainActions) {
  fail('CONTRACT', 'Cannot inspect gas/09_Main.gs (file missing)');
} else {
  const missingGas = CANONICAL_ACTIONS.filter((a) => !gasMainActions.has(a));
  const extraGas = [...gasMainActions].filter((a) => !canonicalSet.has(a));
  if (missingGas.length) {
    fail('CONTRACT', `gas/09_Main.gs missing actions (${missingGas.length}): ${missingGas.join(', ')}`);
  } else {
    pass('CONTRACT', `gas/09_Main.gs registers all ${CANONICAL_ACTIONS.length}/32 canonical RPC actions`);
  }
  if (extraGas.length) {
    fail('CONTRACT', `gas/09_Main.gs contains unexpected action names: ${extraGas.join(', ')}`);
  }
}

const mockApiActions = extractActionsFromFile('js/mockApi.js');
if (!mockApiActions) {
  fail('CONTRACT', 'Cannot inspect js/mockApi.js (file missing)');
} else {
  const missingMock = CANONICAL_ACTIONS.filter((a) => !mockApiActions.has(a));
  const extraMock = [...mockApiActions].filter((a) => !canonicalSet.has(a));
  if (missingMock.length) {
    fail('CONTRACT', `js/mockApi.js missing actions (${missingMock.length}): ${missingMock.join(', ')}`);
  } else {
    pass('CONTRACT', `js/mockApi.js handles all ${CANONICAL_ACTIONS.length}/32 canonical RPC actions`);
  }
  if (extraMock.length) {
    fail('CONTRACT', `js/mockApi.js contains unexpected action names: ${extraMock.join(', ')}`);
  }
}

const frontendActionFiles = jsFiles.filter(
  (f) => f !== 'js/mockApi.js' && f !== 'js/icons.js'
);
const frontendCalledActions = new Set();
const unknownFrontendCalls = [];

for (const jsRel of frontendActionFiles) {
  const raw = readText(jsRel)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1')
    // Ignore prefix guards like action.startsWith('auth.login')
    .replace(/\.startsWith\(\s*['"`][^'"`]+['"`]\s*\)/g, '.startsWith("")');
  ACTION_NAMESPACE_REGEX.lastIndex = 0;
  let m;
  while ((m = ACTION_NAMESPACE_REGEX.exec(raw)) !== null) {
    const act = m[1];
    if (canonicalSet.has(act)) {
      frontendCalledActions.add(act);
    } else if (!act.startsWith('system.v') && !act.endsWith('.js') && !act.endsWith('.css')) {
      unknownFrontendCalls.push(`${jsRel}: "${act}"`);
    }
  }
}

if (unknownFrontendCalls.length) {
  fail('CONTRACT', `Frontend references non-contract action names: ${unknownFrontendCalls.join('; ')}`);
} else {
  pass('CONTRACT', 'Zero non-contract action names referenced in frontend modules');
}

const missingFrontend = CANONICAL_ACTIONS.filter((a) => !frontendCalledActions.has(a));
if (missingFrontend.length) {
  fail(
    'CONTRACT',
    `Frontend modules never call ${missingFrontend.length} canonical action(s): ${missingFrontend.join(', ')}`
  );
} else {
  pass('CONTRACT', `Frontend modules invoke all ${CANONICAL_ACTIONS.length}/32 canonical RPC actions`);
}

// Verify frontend feature modules (excluding js/api.js registry list) call real actions without typos
const moduleOnlyFiles = jsFiles.filter(
  (f) => f.startsWith('js/modules/') || f === 'js/app.js' || f === 'js/state.js'
);
const moduleInvokedActions = new Set();
for (const jsRel of moduleOnlyFiles) {
  const found = extractActionsFromFile(jsRel);
  if (!found) continue;
  for (const act of found) {
    if (canonicalSet.has(act)) moduleInvokedActions.add(act);
  }
}
const uncalledInModules = CANONICAL_ACTIONS.filter((a) => !moduleInvokedActions.has(a));
if (uncalledInModules.length) {
  fail(
    'CONTRACT',
    `Action(s) registered in api.js but never invoked by app/modules: ${uncalledInModules.join(', ')}`
  );
} else {
  pass('CONTRACT', `All ${CANONICAL_ACTIONS.length}/32 RPC actions are actively invoked across js/app.js & js/modules/*`);
}

// ---------------------------------------------------------------------------
// 5. Zero-Secret / Zero-Hardcoded-URL / Zero-Email Hygiene Check
// ---------------------------------------------------------------------------
console.log('\n[5/7] Checking Zero-Secret, Zero-Hardcoded-URL, Zero-Email & Anti-Alert Hygiene...');

const HYGIENE_EXTS = new Set(['.html', '.css', '.js', '.gs', '.json', '.md']);
const allRepoTextFiles = walkFiles(ROOT, (f) => HYGIENE_EXTS.has(path.extname(f).toLowerCase()));

const REAL_GAS_URL_RE = /https:\/\/script\.google\.com\/macros\/s\/AKfy[A-Za-z0-9_-]{15,}/g;
const REAL_SHEET_URL_RE = /docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]{25,}/g;
const REAL_TELEGRAM_TOKEN_RE = /\b\d{8,11}:[A-Za-z0-9_-]{30,}\b/g;
const EMAIL_RE = /[A-Za-z0-9._%+#-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const ALLOWED_PUBLIC_CALENDAR_EMAIL = 'th.th#holiday@group.v.calendar.google.com';
const SYNTHETIC_EMAIL_DOMAINS = /@(?:example\.com|example\.org|example\.local|wela\.demo|wela-demo\.local|wela\.local|demo\.local|test\.local|lab\.local)$/i;

let hygieneIssues = 0;

for (const fullPath of allRepoTextFiles) {
  const relPath = rel(fullPath);
  if (relPath === 'tests/verifySyntaxAndContract.js') continue;
  const content = fs.readFileSync(fullPath, 'utf8');

  if (REAL_GAS_URL_RE.test(content)) {
    fail('HYGIENE', `Hardcoded real GAS deployment URL found in ${relPath}`);
    hygieneIssues++;
  }
  REAL_GAS_URL_RE.lastIndex = 0;

  if (REAL_SHEET_URL_RE.test(content)) {
    fail('HYGIENE', `Hardcoded real Google Sheet ID/URL found in ${relPath}`);
    hygieneIssues++;
  }
  REAL_SHEET_URL_RE.lastIndex = 0;

  if (REAL_TELEGRAM_TOKEN_RE.test(content)) {
    fail('HYGIENE', `Possible Telegram Bot token found in ${relPath}`);
    hygieneIssues++;
  }
  REAL_TELEGRAM_TOKEN_RE.lastIndex = 0;

  EMAIL_RE.lastIndex = 0;
  let m;
  while ((m = EMAIL_RE.exec(content)) !== null) {
    const email = m[0];
    if (email === ALLOWED_PUBLIC_CALENDAR_EMAIL) continue;
    const isDemoOrTestFile = relPath === 'js/mockApi.js' || relPath.startsWith('tests/');
    if (isDemoOrTestFile && SYNTHETIC_EMAIL_DOMAINS.test(email)) continue;
    fail('HYGIENE', `Hardcoded email "${email}" found in ${relPath}`);
    hygieneIssues++;
  }
}

if (fs.existsSync(abs('js/org-config.js'))) {
  const orgCfg = readText('js/org-config.js');
  const urlMatch = orgCfg.match(/GAS_API_URL\s*:\s*(['"`])(.*?)\1/);
  const nameMatch = orgCfg.match(/ORG_NAME\s*:\s*(['"`])(.*?)\1/);
  if (!urlMatch || urlMatch[2].trim() !== '') {
    fail('HYGIENE', 'js/org-config.js MUST keep GAS_API_URL empty ("") in public repo');
    hygieneIssues++;
  }
  if (!nameMatch || nameMatch[2].trim() !== '') {
    fail('HYGIENE', 'js/org-config.js MUST keep ORG_NAME empty ("") in public repo');
    hygieneIssues++;
  }
} else {
  fail('HYGIENE', 'Missing js/org-config.js empty template');
  hygieneIssues++;
}

if (!fs.existsSync(abs('js/org-config.example.js'))) {
  fail('HYGIENE', 'Missing js/org-config.example.js');
  hygieneIssues++;
}

// Check zero window.alert / window.confirm in frontend js/
for (const jsRel of jsFiles) {
  const clean = stripCommentsAndStrings(readText(jsRel));
  if (/\b(?:window\.)?(?:alert|confirm)\s*\(/.test(clean)) {
    fail('HYGIENE', `Forbidden browser alert()/confirm() call found in ${jsRel} (must use native <dialog>)`);
    hygieneIssues++;
  }
}

if (hygieneIssues === 0) {
  pass('HYGIENE', 'Zero secrets, zero hardcoded GAS URLs, zero real emails, empty org-config.js, zero alert()/confirm()');
}

// ---------------------------------------------------------------------------
// 6. SemVer 1.1.0 & Schema v2 Sync Check
// ---------------------------------------------------------------------------
console.log('\n[6/7] Checking SemVer 1.1.0 & Schema v2 sync across all versioned files...');

const targetVersion = versionJson ? versionJson.version : '1.1.0';
if (targetVersion !== '1.1.0') {
  fail('SEMVER', `Expected VERSION.json version "1.1.0", got "${targetVersion}"`);
} else {
  pass('SEMVER', `VERSION.json version === "${targetVersion}"`);
}

const targetSchemaVersion = versionJson ? Number(versionJson.schemaVersion) : 0;
if (targetSchemaVersion !== 2) {
  fail('SEMVER', `Expected VERSION.json schemaVersion === 2, got ${versionJson?.schemaVersion}`);
} else {
  pass('SEMVER', `VERSION.json schemaVersion === ${targetSchemaVersion}`);
}

const escapedVer = targetVersion.replace(/\./g, '\\.');
const semverChecks = [
  {
    file: 'js/version.js',
    re: new RegExp(`APP_VERSION\\s*=\\s*['"\`]${escapedVer}['"\`]`),
    desc: `APP_VERSION = '${targetVersion}' (SemVer SSOT)`,
  },
  {
    file: 'js/version.js',
    re: new RegExp(`SCHEMA_VERSION\\s*=\\s*${targetSchemaVersion}\\b`),
    desc: `SCHEMA_VERSION = ${targetSchemaVersion}`,
  },
  {
    file: 'sw.js',
    re: new RegExp(`CACHE_NAME\\s*=\\s*['"\`]wela-v${escapedVer}['"\`]`),
    desc: `CACHE_NAME = 'wela-v${targetVersion}'`,
  },
  {
    file: 'manifest.json',
    fn: () => manifestJson && manifestJson.version === targetVersion,
    desc: `"version": "${targetVersion}"`,
  },
  {
    file: 'js/config.js',
    fn: () => {
      const txt = readText('js/config.js');
      const hasVer =
        new RegExp(`APP_VERSION\\s*=\\s*['"\`]${escapedVer}['"\`]`).test(txt) ||
        (/from\s+['"]\.\/version\.js['"]/.test(txt) && /\bAPP_VERSION\b/.test(txt));
      const hasSchema =
        new RegExp(`SCHEMA_VERSION\\s*=\\s*${targetSchemaVersion}\\b`).test(txt) ||
        (/from\s+['"]\.\/version\.js['"]/.test(txt) && /\bSCHEMA_VERSION\b/.test(txt));
      return hasVer && hasSchema;
    },
    desc: `APP_VERSION & SCHEMA_VERSION synced (re-exported from ./version.js or '${targetVersion}' / ${targetSchemaVersion})`,
  },
  {
    file: 'gas/00_Config.gs',
    re: new RegExp(`APP_VERSION\\s*=\\s*['"\`]${escapedVer}['"\`]`),
    desc: `APP_VERSION = '${targetVersion}'`,
  },
  {
    file: 'gas/00_Config.gs',
    re: new RegExp(`SCHEMA_VERSION\\s*=\\s*${targetSchemaVersion}\\b`),
    desc: `SCHEMA_VERSION = ${targetSchemaVersion}`,
  },
  {
    file: 'CHANGELOG.md',
    re: new RegExp(`##\\s*\\[${escapedVer}\\]`),
    desc: `## [${targetVersion}]`,
  },
  {
    file: 'RELEASE_NOTES.md',
    re: new RegExp(`\\b${escapedVer}\\b`),
    desc: `references ${targetVersion}`,
  },
  {
    file: 'SPEC.md',
    re: new RegExp(`\\b${escapedVer}\\b`),
    desc: `references ${targetVersion}`,
  },
  {
    file: 'README.md',
    re: new RegExp(`\\b${escapedVer}\\b`),
    desc: `references ${targetVersion}`,
  },
  {
    file: 'DEPLOY_GUIDE.md',
    re: new RegExp(`\\b${escapedVer}\\b`),
    desc: `references ${targetVersion}`,
  },
];

for (const chk of semverChecks) {
  if (!fs.existsSync(abs(chk.file))) {
    fail('SEMVER', `Missing versioned file: ${chk.file}`);
    continue;
  }
  const ok = chk.fn ? chk.fn() : chk.re.test(readText(chk.file));
  if (ok) {
    pass('SEMVER', `${chk.file} synced (${chk.desc})`);
  } else {
    fail('SEMVER', `${chk.file} version mismatch (expected ${chk.desc})`);
  }
}

// ---------------------------------------------------------------------------
// 7. sw.js STATIC_ASSETS & PWA Icon Integrity Check
// ---------------------------------------------------------------------------
console.log('\n[7/7] Checking sw.js STATIC_ASSETS completeness & PWA icons...');

if (fs.existsSync(abs('sw.js'))) {
  const swSrc = readText('sw.js');
  const assetsBlockMatch = swSrc.match(/STATIC_ASSETS\s*=\s*\[([\s\S]*?)\]/);
  if (!assetsBlockMatch) {
    fail('PWA', 'Could not locate STATIC_ASSETS array in sw.js');
  } else {
    const listedAssets = [];
    const strRe = /['"`]([^'"`]+)['"`]/g;
    let m;
    while ((m = strRe.exec(assetsBlockMatch[1])) !== null) {
      listedAssets.push(m[1]);
    }
    const normalizedSet = new Set();
    let missingOnDisk = 0;
    for (const rawAsset of listedAssets) {
      let norm = rawAsset.replace(/^\.\//, '').replace(/^\//, '');
      if (norm === '' || norm === '.') norm = 'index.html';
      normalizedSet.add(norm);
      if (!fs.existsSync(abs(norm))) {
        fail('PWA', `sw.js STATIC_ASSETS entry does not exist on disk: "${rawAsset}"`);
        missingOnDisk++;
      }
    }
    if (missingOnDisk === 0) {
      pass('PWA', `All ${listedAssets.length} entries in sw.js STATIC_ASSETS exist on disk`);
    }

    // Verify every runtime frontend file is precached (exclude *.example.js template)
    const expectedFrontendAssets = [
      'index.html',
      'manifest.json',
      'VERSION.json',
      ...walkFiles(abs('css'), (f) => f.endsWith('.css')).map(rel),
      ...jsFiles.filter((f) => !f.endsWith('.example.js')),
      ...walkFiles(abs('assets/icons')).map(rel),
    ];
    const uncached = expectedFrontendAssets.filter((f) => !normalizedSet.has(f));
    if (uncached.length) {
      fail('PWA', `Frontend files missing from sw.js STATIC_ASSETS: ${uncached.join(', ')}`);
    } else {
      pass('PWA', `All ${expectedFrontendAssets.length} local frontend/icon assets are listed in sw.js STATIC_ASSETS`);
    }

    if (!normalizedSet.has('js/modules/about.js')) {
      fail('PWA', 'sw.js STATIC_ASSETS must include v1.1.0 module js/modules/about.js');
    } else {
      pass('PWA', 'sw.js STATIC_ASSETS explicitly includes js/modules/about.js');
    }
  }
}

if (manifestJson && Array.isArray(manifestJson.icons)) {
  for (const ico of manifestJson.icons) {
    const norm = String(ico.src || '').replace(/^\.\//, '').replace(/^\//, '');
    if (!fs.existsSync(abs(norm))) {
      fail('PWA', `manifest.json icon missing on disk: "${ico.src}"`);
    }
  }
  pass('PWA', `All ${manifestJson.icons.length} manifest.json icon entries resolved`);
} else {
  fail('PWA', 'manifest.json missing icons array');
}

for (const [pngRel, expected] of Object.entries(EXPECTED_PNG_DIMENSIONS)) {
  const full = abs(pngRel);
  if (!fs.existsSync(full)) {
    fail('PWA', `Missing required PWA PNG icon: ${pngRel}`);
    continue;
  }
  const info = readPngDimensions(full);
  if (!info) {
    fail('PWA', `${pngRel} is not a valid PNG file`);
  } else if (info.width !== expected.width || info.height !== expected.height) {
    fail(
      'PWA',
      `${pngRel} has dimensions ${info.width}x${info.height} (expected ${expected.width}x${expected.height})`
    );
  } else {
    pass('PWA', `${pngRel} valid PNG (${info.width}x${info.height}, ${info.bytes} bytes)`);
  }
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------
console.log('\n============================================================');
console.log(`Wela v${targetVersion} Verification Summary: ${passCount} passed, ${warnings.length} warnings, ${failures.length} failed`);
console.log('============================================================');

if (failures.length > 0) {
  console.error('\nFailed checks:');
  for (const f of failures) {
    console.error(`  - [${f.section}] ${f.msg}`);
  }
  process.exit(1);
}
process.exit(0);
