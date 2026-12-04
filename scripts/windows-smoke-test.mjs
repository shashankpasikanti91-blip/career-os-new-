#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const root = process.cwd();
const args = process.argv.slice(2);
const dirFlagIdx = args.indexOf('--bundle-dir');
const bundleDir =
  dirFlagIdx !== -1 && args[dirFlagIdx + 1]
    ? path.resolve(root, args[dirFlagIdx + 1])
    : path.join(root, 'release', 'CareerOS-Windows-Portable');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 3017;
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

function assertPeWin64Binary(exePath) {
  assert.ok(fs.existsSync(exePath), `Missing Windows Node executable: ${exePath}`);
  const buf = fs.readFileSync(exePath);
  assert.ok(buf.length >= 256 && buf.readUInt16LE(0) === 0x5a4d, 'node.exe missing MZ header');
  const peOffset = buf.readUInt32LE(0x3c);
  assert.equal(buf.toString('ascii', peOffset, peOffset + 4), 'PE\0\0', 'node.exe invalid PE signature');
  assert.equal(buf.readUInt16LE(peOffset + 4), 0x8664, 'node.exe must be x64 (0x8664)');
}

async function waitForHealth(port, proc, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (proc?.child && proc.child.exitCode !== null) {
      throw new Error(
        `Career OS server exited prematurely with code ${proc.child.exitCode} before /api/health.\nOutput:\n${proc.getOutput()}`
      );
    }
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (res.ok) return await res.json();
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(
    `Timed out waiting for Career OS health on 127.0.0.1:${port}.\nServer output:\n${proc ? proc.getOutput() : '(none)'}`
  );
}

async function httpJson(port, method, urlPath, body, headers = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, headers: res.headers, json, text };
}

function startServerProcess(workDir, port, runtimeBinary) {
  const env = {
    ...process.env,
    TEMP: os.tmpdir(),
    TMP: os.tmpdir(),
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: String(port),
    APP_PORT: String(port),
    APP_URL: `http://127.0.0.1:${port}`,
    POSTGRES_HOST: '',
    DATABASE_URL: '',
    PGHOST: '',
    PGPORT: '',
    PGDATABASE: '',
    PGUSER: '',
    PGPASSWORD: '',
  };
  let output = '';
  const child = spawn(runtimeBinary, [path.join(workDir, 'dist-server', 'server.mjs')], {
    cwd: workDir,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => (output += d.toString()));
  child.stderr.on('data', (d) => (output += d.toString()));
  return { child, getOutput: () => output };
}

async function stopServerProcess(proc) {
  if (!proc || !proc.child) return;
  if (proc.child.exitCode === null) {
    if (process.platform === 'win32' && proc.child.pid) {
      try {
        execFileSync('taskkill', ['/PID', String(proc.child.pid), '/T', '/F'], { stdio: 'ignore' });
      } catch {
        try {
          proc.child.kill();
        } catch {}
      }
      await new Promise((r) => setTimeout(r, 300));
      return;
    }
    proc.child.kill('SIGTERM');
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        try {
          proc.child.kill('SIGKILL');
        } catch {}
        resolve();
      }, 3000);
      proc.child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
}

async function main() {
  const report = {
    bundleDir,
    hostPlatform: process.platform,
    packagedRuntimeUsed: process.platform === 'win32',
    passed: [],
    pendingPhysicalWindows: [],
  };

  console.log(`=== Career OS Windows Self-Contained Smoke Test (${bundleDir}) ===`);

  // 1. Validate packaged deliverables & security hygiene
  assert.ok(fs.existsSync(bundleDir), `Bundle directory not found: ${bundleDir}`);
  const winNodeExe = path.join(bundleDir, '.runtime', 'node', 'node.exe');
  assertPeWin64Binary(winNodeExe);
  for (const required of [
    path.join('dist', 'index.html'),
    path.join('dist-server', 'server.mjs'),
    path.join('node_modules', 'express', 'package.json'),
    path.join('node_modules', '@google', 'genai', 'package.json'),
    path.join('node_modules', 'dotenv', 'package.json'),
    path.join('deploy', 'windows', 'Setup-CareerOS.cmd'),
    path.join('deploy', 'windows', 'install-local.ps1'),
    path.join('deploy', 'windows', 'Uninstall-CareerOS.ps1'),
    path.join('deploy', 'windows', 'CareerOS-Installer.iss'),
    'LICENSE',
    'NOTICE.md',
    'DISCLAIMER.md',
    '.env.example',
  ]) {
    assert.ok(fs.existsSync(path.join(bundleDir, required)), `Missing packaged deliverable: ${required}`);
  }
  for (const forbidden of ['.env', '.env.local', 'data', 'backups', '.git']) {
    assert.equal(fs.existsSync(path.join(bundleDir, forbidden)), false, `Sensitive directory/file must NOT exist in bundle: ${forbidden}`);
  }
  for (const devPkg of ['typescript', 'esbuild', 'tsx', '@tailwindcss/vite']) {
    assert.equal(
      fs.existsSync(path.join(bundleDir, 'node_modules', devPkg)),
      false,
      `Dev-only package should not be present in production node_modules: ${devPkg}`
    );
  }
  report.passed.push('Package integrity, PE x64 Node 22 runtime, production node_modules, and zero-secret sweep');

  // 2. Stage isolated temporary install folder (without using developer global Node on Windows!)
  const tmpInstallDir = fs.mkdtempSync(path.join(os.tmpdir(), 'careeros-win-smoke-'));
  const runtimeBinary = process.platform === 'win32' ? path.join(tmpInstallDir, '.runtime', 'node', 'node.exe') : process.execPath;

  let serverProc = null;
  try {
    fs.cpSync(bundleDir, tmpInstallDir, { recursive: true });
    fs.mkdirSync(path.join(tmpInstallDir, 'data', 'uploads', 'resumes'), { recursive: true });
    fs.mkdirSync(path.join(tmpInstallDir, 'backups'), { recursive: true });

    const port = await getFreePort();
    const secretKey = crypto.randomBytes(32).toString('hex');
    const sessionSecret = crypto.randomBytes(24).toString('hex');
    let envText = fs.readFileSync(path.join(tmpInstallDir, '.env.example'), 'utf-8');
    envText = envText
      .replace(/APP_PORT="3017"/, `APP_PORT="${port}"`)
      .replace(/APP_URL="http:\/\/127\.0\.0\.1:3017"/, `APP_URL="http://127.0.0.1:${port}"`)
      .replace(/CAREER_OS_SECRET_KEY=""/, `CAREER_OS_SECRET_KEY="${secretKey}"`)
      .replace(/SESSION_SECRET=""/, `SESSION_SECRET="${sessionSecret}"`)
      .replace(/POSTGRES_HOST=".*"/, 'POSTGRES_HOST=""')
      .replace(/DATABASE_URL=".*"/, 'DATABASE_URL=""');
    envText += `\nHOST="127.0.0.1"\nPORT="${port}"\nNODE_ENV="production"\n`;
    fs.writeFileSync(path.join(tmpInstallDir, '.env'), envText, 'utf-8');

    // Verify packaged runtime version on Windows
    if (process.platform === 'win32') {
      const nodeVer = execFileSync(runtimeBinary, ['-v'], { encoding: 'utf-8' }).trim();
      assert.ok(nodeVer.startsWith('v22.'), `Expected packaged Node 22 LTS, got ${nodeVer}`);
      report.passed.push(`Packaged Windows runtime execution verified (${nodeVer})`);
    }

    // 3. Boot #1: Startup, SQLite initialization & /api/health
    console.log('[smoke] Boot #1 starting Career OS...');
    serverProc = startServerProcess(tmpInstallDir, port, runtimeBinary);
    const health = await waitForHealth(port, serverProc);
    assert.equal(health.ok, true);
    assert.equal(health.database?.engine, 'sqlite');
    assert.equal(health.database?.ok, true);
    assert.ok(fs.existsSync(path.join(tmpInstallDir, 'data', 'career-os.db')), 'SQLite database must be initialized');

    const rootHtml = await fetch(`http://127.0.0.1:${port}/`).then((r) => r.text());
    assert.ok(rootHtml.includes('Career OS'), 'Frontend index.html must load cleanly');
    report.passed.push('Application startup, SQLite initialization, UI serving, and /api/health');

    // 4. Workspaces, login / passcode claim, unlock & workspace isolation
    const usersRes = await httpJson(port, 'GET', '/api/users');
    assert.equal(usersRes.status, 200);
    assert.equal(usersRes.json.length, 3, 'Must expose 3 isolated workspaces');

    const claimRes = await httpJson(port, 'POST', '/api/auth/claim', { passcode: 'SmokePass!2026' }, { 'x-career-user': 'user-1' });
    assert.equal(claimRes.status, 200);
    assert.ok(claimRes.json?.token, 'Claiming workspace passcode must return session token');

    const lockedCheck = await httpJson(port, 'GET', '/api/applications', undefined, { 'x-career-user': 'user-1' });
    assert.equal(lockedCheck.status, 401, 'Locked workspace must reject unauthenticated access');

    const unlockRes = await httpJson(port, 'POST', '/api/auth/unlock', { passcode: 'SmokePass!2026' }, { 'x-career-user': 'user-1' });
    assert.equal(unlockRes.status, 200);
    const token = unlockRes.json.token;
    const authHeaders = {
      'x-career-user': 'user-1',
      'x-career-session': token,
    };
    report.passed.push('Workspace creation/directory, passcode claim, 401 lock guard, and unlock');

    // 5. Resume Upload (persisted to disk & database even without AI API key)
    const form = new FormData();
    form.append('resume', new Blob(['Alex Tan\nSenior Backend Engineer\nTypeScript, Node.js, PostgreSQL, AWS\nSingapore'], { type: 'text/plain' }), 'smoke-resume.txt');
    const uploadRes = await fetch(`http://127.0.0.1:${port}/api/profile/import-resume`, {
      method: 'POST',
      headers: authHeaders,
      body: form,
    });
    // Without AI API key configured, extraction gracefully errors after persisting the uploaded file record
    assert.ok([200, 500].includes(uploadRes.status), `Unexpected upload status: ${uploadRes.status}`);
    const resumesList = await httpJson(port, 'GET', '/api/resumes', undefined, authHeaders);
    assert.equal(resumesList.status, 200);
    assert.ok(resumesList.json.length >= 1, 'Uploaded resume metadata must be persisted');
    assert.ok(fs.existsSync(resumesList.json[0].storagePath), 'Uploaded resume file must exist inside data/uploads/resumes');
    report.passed.push('Resume upload & disk persistence without AI key');

    // 6. Job Discovery (Safe Test Adapter in Test Mode) & Quick Skill Match
    const settingsRes = await httpJson(port, 'GET', '/api/settings', undefined, authHeaders);
    assert.equal(settingsRes.status, 200);
    await httpJson(port, 'PUT', '/api/settings', { ...settingsRes.json, productionMode: false }, authHeaders);

    const discoverRes = await httpJson(
      port,
      'POST',
      '/api/jobs/discover',
      { providerIds: ['SAFE_TEST_ADAPTER'], countries: ['SG', 'IN'], limit: 5 },
      authHeaders
    );
    assert.equal(discoverRes.status, 200);
    assert.ok(discoverRes.json.inserted >= 1, 'Job discovery must insert discovered roles');

    const jobsRes = await httpJson(port, 'GET', '/api/jobs', undefined, authHeaders);
    assert.equal(jobsRes.status, 200);
    assert.ok(jobsRes.json.length >= 1);

    const qmRes = await httpJson(port, 'POST', `/api/jobs/${jobsRes.json[0].id}/quick-match`, {}, authHeaders);
    assert.equal(qmRes.status, 200);
    assert.equal(qmRes.json?.match?.aiProvider, 'LOCAL_RULES');
    report.passed.push('Job discovery and deterministic Quick Skill Match');

    // 7. Tracker Loading & CSV Export
    const createApp = await httpJson(
      port,
      'POST',
      '/api/applications/manual',
      {
        title: 'Staff Systems Engineer',
        company: 'APAC Cloud Systems',
        countryCode: 'SG',
        applyUrl: 'https://example.com/jobs/apac-cloud-1',
      },
      authHeaders
    );
    assert.ok([200, 201].includes(createApp.status), `Unexpected createApp status: ${createApp.status}`);

    const trackerRes = await httpJson(port, 'GET', '/api/applications', undefined, authHeaders);
    assert.equal(trackerRes.status, 200);
    assert.equal(trackerRes.json.length, 1);

    const user2Tracker = await httpJson(port, 'GET', '/api/applications', undefined, { 'x-career-user': 'user-2' });
    assert.equal(user2Tracker.status, 200);
    assert.equal(user2Tracker.json.length, 0, 'Workspace user-2 must remain isolated from user-1');

    const csvRes = await fetch(`http://127.0.0.1:${port}/api/applications/export.csv`, { headers: authHeaders });
    const csvHeader = (await csvRes.text()).split('\n')[0];
    assert.equal(csvHeader.split(',').length, 17, 'Tracker CSV export must contain 17 data columns');
    report.passed.push('Tracker loading, 17-column CSV export, and workspace isolation');

    // 7b. Full CRUD + Phase 8 Legal, Privacy Consent, Support, Feedback, Enquiries & Insights
    const createdAppId = createApp.json?.id;
    assert.ok(createdAppId, 'Manual application must return ID');
    const appUpdateRes = await httpJson(
      port,
      'PUT',
      `/api/applications/${createdAppId}`,
      { title: 'Principal Systems Engineer', company: 'APAC Cloud Systems', countryCode: 'SG', notes: 'Updated via smoke test' },
      authHeaders
    );
    assert.equal(appUpdateRes.status, 200);
    assert.equal(appUpdateRes.json?.job?.title, 'Principal Systems Engineer');

    const legalDocsRes = await httpJson(port, 'GET', '/api/legal/documents', undefined, authHeaders);
    assert.equal(legalDocsRes.status, 200);
    assert.ok(Array.isArray(legalDocsRes.json) && legalDocsRes.json.length >= 6, 'Bundled legal markdown docs must load');

    const analyticsConsentRes = await httpJson(port, 'GET', '/api/privacy/activity-consent', undefined, authHeaders);
    assert.equal(analyticsConsentRes.status, 200);
    assert.equal(analyticsConsentRes.json?.enabled, false, 'Anonymous diagnostics must default to OFF');

    const ticketRes = await httpJson(
      port,
      'POST',
      '/api/support/tickets',
      { category: 'WINDOWS_INSTALLER_SETUP', subject: 'Smoke Check', description: 'Verifying ticket creation in bundled runtime.' },
      authHeaders
    );
    assert.ok([200, 201].includes(ticketRes.status), `Unexpected ticket status: ${ticketRes.status}`);
    assert.match(ticketRes.json?.ticket?.ticketCode || '', /^SRP-\d{4}-\d{5}$/);
    assert.equal(ticketRes.json?.ticket?.deliveryMode, 'LOCAL_ONLY_NOT_SENT_EXTERNALLY');

    const fbRes = await httpJson(
      port,
      'POST',
      '/api/feedback',
      { category: 'FEATURE_REQUEST', title: 'Smoke Feedback', details: 'Works cleanly.', anonymous: true, rating: 5 },
      authHeaders
    );
    assert.ok([200, 201].includes(fbRes.status), `Unexpected feedback status: ${fbRes.status}`);
    assert.match(fbRes.json?.referenceCode || '', /^SRP-FB-\d{4}-\d{5}$/);

    const enqRes = await httpJson(
      port,
      'POST',
      '/api/enquiries',
      { name: 'Smoke User', contactEmail: 'smoke@example.org', category: 'Business Automation', description: 'Testing enquiry flow.' },
      authHeaders
    );
    assert.ok([200, 201].includes(enqRes.status), `Unexpected enquiry status: ${enqRes.status}`);
    assert.equal(enqRes.json?.marketingConsent, false, 'Marketing consent must default to false');

    const insightsRes = await httpJson(port, 'GET', '/api/insights/summary', undefined, authHeaders);
    assert.equal(insightsRes.status, 200);
    assert.equal(insightsRes.json?.diagnosticsConsentEnabled, false);
    assert.ok(insightsRes.json?.supportSummary?.totalTickets >= 1);

    const user2Tickets = await httpJson(port, 'GET', '/api/support/tickets', undefined, { 'x-career-user': 'user-2' });
    assert.equal(user2Tickets.status, 200);
    assert.equal(user2Tickets.json.length, 0, 'Support tickets must be workspace-isolated');
    report.passed.push('Full CRUD, legal document bundling, privacy defaults (OFF), support/feedback/enquiries, and insights');

    // 8. Backup & Restore
    const backupRes = await httpJson(port, 'GET', '/api/backup/export', undefined, authHeaders);
    assert.equal(backupRes.status, 200);
    const backupText = JSON.stringify(backupRes.json);
    assert.equal(backupText.includes(secretKey), false, 'Backup must NEVER contain CAREER_OS_SECRET_KEY');
    assert.ok(Object.keys(backupRes.json).length >= 20, 'Backup snapshot must contain full table schema');

    const restoreRes = await httpJson(port, 'POST', '/api/backup/restore', backupRes.json, authHeaders);
    assert.equal(restoreRes.status, 200);
    assert.equal(restoreRes.json.ok, true);
    report.passed.push('Backup export (secret-free) and restore');

    // 9. Restart & Database Persistence Verification
    console.log('[smoke] Restarting Career OS & checking SQLite persistence...');
    await stopServerProcess(serverProc);
    serverProc = startServerProcess(tmpInstallDir, port, runtimeBinary);
    await waitForHealth(port, serverProc);

    const unlockAfterRestart = await httpJson(
      port,
      'POST',
      '/api/auth/unlock',
      { passcode: 'SmokePass!2026' },
      { 'x-career-user': 'user-1' }
    );
    assert.equal(unlockAfterRestart.status, 200);
    const postRestartAuth = {
      'x-career-user': 'user-1',
      'x-career-session': unlockAfterRestart.json.token,
    };

    const trackerAfterRestart = await httpJson(port, 'GET', '/api/applications', undefined, postRestartAuth);
    const resumesAfterRestart = await httpJson(port, 'GET', '/api/resumes', undefined, postRestartAuth);
    assert.equal(trackerAfterRestart.json.length, 1, 'Application record must persist after restart');
    assert.ok(resumesAfterRestart.json.length >= 1, 'Resume record must persist after restart');
    report.passed.push('Application restart and SQLite persistence');

    await stopServerProcess(serverProc);
    serverProc = null;

    // 10. Clean Uninstall & User-Data Preservation
    console.log('[smoke] Verifying uninstall data preservation...');
    if (process.platform === 'win32') {
      execFileSync(
        'powershell.exe',
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(tmpInstallDir, 'deploy', 'windows', 'Uninstall-CareerOS.ps1')],
        { cwd: tmpInstallDir, stdio: 'inherit' }
      );
    } else {
      for (const removed of ['.runtime', 'dist', 'dist-server', 'node_modules']) {
        fs.rmSync(path.join(tmpInstallDir, removed), { recursive: true, force: true });
      }
    }

    assert.ok(fs.existsSync(path.join(tmpInstallDir, 'data', 'career-os.db')), 'Default uninstall must preserve SQLite database');
    assert.ok(fs.existsSync(path.join(tmpInstallDir, '.env')), 'Default uninstall must preserve .env encryption keys');
    const preservedResumes = fs.readdirSync(path.join(tmpInstallDir, 'data', 'uploads', 'resumes'));
    assert.ok(preservedResumes.length >= 1, 'Default uninstall must preserve uploaded resumes');
    report.passed.push('Clean uninstall preserves SQLite DB, uploaded resumes, backups, and .env');

    // Explicit -RemoveUserData check on Windows
    if (process.platform === 'win32') {
      execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          path.join(tmpInstallDir, 'deploy', 'windows', 'Uninstall-CareerOS.ps1'),
          '-RemoveUserData',
          '-Silent',
        ],
        { cwd: tmpInstallDir, stdio: 'inherit' }
      );
      assert.equal(fs.existsSync(path.join(tmpInstallDir, 'data')), false, 'Explicit -RemoveUserData must delete data directory');
      assert.equal(fs.existsSync(path.join(tmpInstallDir, '.env')), false, 'Explicit -RemoveUserData must delete .env');
      report.passed.push('Explicit -RemoveUserData complete removal verified');
    }

    // Physical Windows 11 desktop items that still cannot be executed on Linux or headless CI
    report.pendingPhysicalWindows.push(
      'Interactive Inno Setup GUI wizard (Finish auto-launch & browser tab opening on Windows 11 desktop)',
      'Standard non-admin Windows 11 UAC & Desktop/Start Menu shortcut double-click launch',
      'Windows SmartScreen reputation check & live Google OAuth loopback sign-in on Windows 11 browser'
    );
    if (process.platform !== 'win32') {
      report.pendingPhysicalWindows.unshift(
        'Direct Windows x64 execution of .runtime/node/node.exe, Setup-CareerOS.cmd, and Uninstall-CareerOS.ps1 (run automatically in GitHub Actions windows-latest workflow or physical Windows 11 PC)',
        'Inno Setup (iscc) compilation & test installation of CareerOS-Setup-x64.exe'
      );
    }

    console.log('\n=== Windows Smoke Test Summary ===');
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await stopServerProcess(serverProc);
    fs.rmSync(tmpInstallDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 });
  }
}

main().catch((err) => {
  console.error('Windows smoke test FAILED:', err);
  process.exit(1);
});
