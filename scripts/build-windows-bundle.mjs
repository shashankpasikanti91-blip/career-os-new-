#!/usr/bin/env node
import { execFileSync, execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const outDir = path.join(root, 'release', 'CareerOS-Windows-Portable');
const zipOutPath = path.join(root, 'release', 'CareerOS-Windows-Portable.zip');
const cacheDir = path.join(root, '.cache', 'node-win-x64');
const args = new Set(process.argv.slice(2));
const skipZip = args.has('--skip-zip');

const NODE_DIST_BASE = 'https://nodejs.org/dist/latest-v22.x';

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex').toLowerCase();
}

function assertPeWin64Binary(exePath) {
  if (!fs.existsSync(exePath)) {
    throw new Error(`Missing Windows node executable at ${exePath}`);
  }
  const buf = fs.readFileSync(exePath);
  if (buf.length < 256 || buf.readUInt16LE(0) !== 0x5a4d) {
    throw new Error(`Invalid PE executable (missing MZ header): ${exePath}`);
  }
  const peOffset = buf.readUInt32LE(0x3c);
  if (peOffset + 6 >= buf.length || buf.toString('ascii', peOffset, peOffset + 4) !== 'PE\0\0') {
    throw new Error(`Invalid PE header signature in: ${exePath}`);
  }
  const machine = buf.readUInt16LE(peOffset + 4);
  if (machine !== 0x8664) {
    throw new Error(`Expected x64 PE machine (0x8664), got 0x${machine.toString(16)} in ${exePath}`);
  }
}

async function resolveAndVerifyWindowsNodeZip() {
  fs.mkdirSync(cacheDir, { recursive: true });
  const shasumUrl = `${NODE_DIST_BASE}/SHASUMS256.txt`;
  let shasumText = '';
  const shasumCachePath = path.join(cacheDir, 'SHASUMS256.txt');

  try {
    const res = await fetch(shasumUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    shasumText = await res.text();
    fs.writeFileSync(shasumCachePath, shasumText, 'utf-8');
  } catch (err) {
    if (fs.existsSync(shasumCachePath)) {
      console.warn(`Warning: Failed to fetch ${shasumUrl} (${err.message}); using cached SHASUMS256.txt.`);
      shasumText = fs.readFileSync(shasumCachePath, 'utf-8');
    } else {
      throw new Error(`Could not fetch Node.js 22 checksums from ${shasumUrl}: ${err.message}`);
    }
  }

  const line = shasumText
    .split(/\r?\n/)
    .find((l) => /^([0-9a-fA-F]{64})\s+(node-v22\.\d+\.\d+-win-x64\.zip)$/.test(l.trim()));

  if (!line) {
    throw new Error(`Could not find node-v22.x-win-x64.zip in ${shasumUrl}`);
  }

  const match = line.trim().match(/^([0-9a-fA-F]{64})\s+(node-v22\.\d+\.\d+-win-x64\.zip)$/);
  const expectedSha = match[1].toLowerCase();
  const zipName = match[2];
  const cachedZipPath = path.join(cacheDir, zipName);

  if (fs.existsSync(cachedZipPath)) {
    const existingSha = sha256File(cachedZipPath);
    if (existingSha === expectedSha) {
      console.log(`   Using cached ${zipName} (SHA-256 verified: ${expectedSha.slice(0, 16)}...)`);
      return { zipPath: cachedZipPath, zipName, expectedSha };
    }
    fs.rmSync(cachedZipPath, { force: true });
  }

  const downloadUrl = `${NODE_DIST_BASE}/${zipName}`;
  console.log(`   Downloading ${downloadUrl} ...`);
  const zipRes = await fetch(downloadUrl);
  if (!zipRes.ok) {
    throw new Error(`Failed downloading ${downloadUrl}: HTTP ${zipRes.status}`);
  }
  const arrayBuf = await zipRes.arrayBuffer();
  fs.writeFileSync(cachedZipPath, Buffer.from(arrayBuf));

  const actualSha = sha256File(cachedZipPath);
  if (actualSha !== expectedSha) {
    fs.rmSync(cachedZipPath, { force: true });
    throw new Error(`SHA-256 mismatch for ${zipName}: expected ${expectedSha}, got ${actualSha}`);
  }

  console.log(`   Verified SHA-256 for ${zipName}: ${actualSha}`);
  return { zipPath: cachedZipPath, zipName, expectedSha };
}

function runEncodedPowerShell(script) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], { stdio: 'inherit' });
}

function extractZip(zipFile, destDir) {
  fs.rmSync(destDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  fs.mkdirSync(destDir, { recursive: true });
  if (process.platform === 'win32') {
    const zipEsc = zipFile.replace(/'/g, "''");
    const dstEsc = destDir.replace(/'/g, "''");
    runEncodedPowerShell(
      `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${zipEsc}', '${dstEsc}')`
    );
  } else {
    try {
      execFileSync('unzip', ['-q', zipFile, '-d', destDir], { stdio: 'inherit' });
    } catch {
      execFileSync('python3', ['-m', 'zipfile', '-e', zipFile, destDir], { stdio: 'inherit' });
    }
  }
}

function createZipFromDirContents(sourceDir, outZipPath) {
  fs.rmSync(outZipPath, { force: true, maxRetries: 10, retryDelay: 300 });
  if (process.platform === 'win32') {
    const srcEsc = sourceDir.replace(/'/g, "''");
    const dstEsc = outZipPath.replace(/'/g, "''");
    runEncodedPowerShell(
      `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${srcEsc}', '${dstEsc}', [System.IO.Compression.CompressionLevel]::Optimal, $false)`
    );
  } else {
    execFileSync(
      'python3',
      [
        '-c',
        `
import os, sys, zipfile
src, dst = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
    for base, dirs, files in os.walk(src):
        dirs.sort()
        files.sort()
        for f in files:
            full = os.path.join(base, f)
            rel = os.path.relpath(full, src)
            zf.write(full, rel)
`,
        sourceDir,
        outZipPath,
      ],
      { stdio: 'inherit' }
    );
  }
}

function verifyServerExternalsAndProductionTree(bundleDir) {
  const serverMjs = fs.readFileSync(path.join(bundleDir, 'dist-server', 'server.mjs'), 'utf-8');
  const importedPkgs = new Set();
  const re = /(?:from\s+|import\s*\(\s*)["']([^"']+)["']/g;
  let m;
  while ((m = re.exec(serverMjs)) !== null) {
    const spec = m[1];
    if (spec.startsWith('node:') || spec.startsWith('.') || spec.startsWith('/')) continue;
    // vite is dynamically imported strictly when NODE_ENV !== 'production'
    if (spec === 'vite') continue;
    const pkgName = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
    importedPkgs.add(pkgName);
  }

  for (const pkgName of importedPkgs) {
    const pkgJsonPath = path.join(bundleDir, 'node_modules', pkgName, 'package.json');
    if (!fs.existsSync(pkgJsonPath)) {
      throw new Error(`Missing production dependency required by dist-server/server.mjs: ${pkgName}`);
    }
  }

  // Ensure heavy dev/build-only tools were NOT installed into production node_modules
  for (const devPkg of ['typescript', 'esbuild', 'tsx', 'vite', '@tailwindcss/vite', '@vitejs/plugin-react', 'autoprefixer']) {
    const devDir = path.join(bundleDir, 'node_modules', devPkg);
    if (fs.existsSync(devDir)) {
      throw new Error(`Development package should not be bundled in production node_modules: ${devPkg}`);
    }
  }

  // Ensure zero foreign native binaries in node_modules
  const walkNativeCheck = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walkNativeCheck(full);
      } else if (/\.(node|so|dylib)(\.\d+)*$/i.test(entry.name)) {
        if (!/win32|x64\.node$/i.test(entry.name) || /linux|darwin|alpine/i.test(full)) {
          throw new Error(`Incompatible non-Windows native binary found inside production node_modules: ${full}`);
        }
      }
    }
  };
  walkNativeCheck(path.join(bundleDir, 'node_modules'));

  // Security hygiene sweep on staged bundle
  const forbiddenNames = new Set([
    '.env',
    '.env.local',
    '.env.production',
    '.app_encryption_key',
    '.git',
    'data',
    'backups',
    'firebase-applet-config.json',
  ]);
  const sweepSecurity = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(bundleDir, full);
      if (rel.startsWith('.runtime') || rel.startsWith('node_modules')) continue;
      if (forbiddenNames.has(entry.name)) {
        throw new Error(`Forbidden user/secret file or folder staged in release bundle: ${rel}`);
      }
      if (entry.isFile() && /\.(db|db-wal|db-shm|sqlite|sqlite3|pem|key|p12|pfx)$/i.test(entry.name)) {
        throw new Error(`Forbidden database or key file staged in release bundle: ${rel}`);
      }
      if (entry.isFile() && /(^|\/)(client_secret.*\.json|.*service-account.*\.json)$/i.test(rel.replace(/\\/g, '/'))) {
        throw new Error(`Forbidden Google OAuth secret file staged in release bundle: ${rel}`);
      }
      if (entry.isDirectory()) sweepSecurity(full);
    }
  };
  sweepSecurity(bundleDir);

  return [...importedPkgs].sort();
}

async function main() {
  console.log('=== Career OS Self-Contained Windows 11 x64 Distribution Builder ===');

  console.log('1. Building Vite production frontend (npm run build)...');
  execSync('npm run build', { stdio: 'inherit' });

  console.log('2. Building Express production backend bundle (npm run build:server)...');
  execSync('npm run build:server', { stdio: 'inherit' });

  console.log('3. Staging clean distribution directory (excluding secrets, .env, data/, backups/, .git/)...');
  fs.rmSync(outDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  fs.mkdirSync(outDir, { recursive: true });

  const filesToCopy = [
    'package.json',
    'package-lock.json',
    '.env.example',
    'LICENSE',
    'NOTICE.md',
    'DISCLAIMER.md',
    'TERMS_OF_USE.md',
    'PRIVACY.md',
    'SECURITY.md',
    'THIRD_PARTY_NOTICES.md',
    'DATA_PROCESSING_NOTICE.md',
    'ACCEPTABLE_USE_POLICY.md',
    'README.md',
    'USER_GUIDE.md',
  ];
  const dirsToCopy = ['dist', 'dist-server', 'deploy'];

  for (const file of filesToCopy) {
    const src = path.join(root, file);
    if (!fs.existsSync(src)) {
      throw new Error(`Required release file missing: ${file}`);
    }
    fs.copyFileSync(src, path.join(outDir, file));
  }
  for (const dir of dirsToCopy) {
    const src = path.join(root, dir);
    if (!fs.existsSync(src)) {
      throw new Error(`Required release directory missing: ${dir}`);
    }
    fs.cpSync(src, path.join(outDir, dir), { recursive: true });
  }

  console.log('4. Bundling verified Windows x64 portable Node.js 22 LTS runtime...');
  const { zipPath, zipName, expectedSha } = await resolveAndVerifyWindowsNodeZip();
  const tempExtractDir = path.join(cacheDir, '_extract_tmp');
  extractZip(zipPath, tempExtractDir);
  const extractedEntries = fs.readdirSync(tempExtractDir, { withFileTypes: true }).filter((d) => d.isDirectory());
  if (extractedEntries.length === 0) {
    throw new Error(`Extracted Windows Node runtime directory is empty for ${zipName}`);
  }
  const innerRuntimeDir = path.join(tempExtractDir, extractedEntries[0].name);
  const targetRuntimeDir = path.join(outDir, '.runtime', 'node');
  fs.mkdirSync(path.dirname(targetRuntimeDir), { recursive: true });
  try {
    fs.renameSync(innerRuntimeDir, targetRuntimeDir);
  } catch {
    fs.cpSync(innerRuntimeDir, targetRuntimeDir, { recursive: true });
  }
  fs.rmSync(tempExtractDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });

  const bundledNodeExe = path.join(targetRuntimeDir, 'node.exe');
  assertPeWin64Binary(bundledNodeExe);
  console.log(`   Bundled Windows x64 runtime verified: ${bundledNodeExe}`);

  console.log('5. Installing production-only dependencies (npm ci --omit=dev)...');
  const npmCiCmd =
    process.platform === 'win32'
      ? 'npm ci --omit=dev --no-audit --no-fund --prefer-offline'
      : 'npm ci --omit=dev --os=win32 --cpu=x64 --no-audit --no-fund';
  execSync(npmCiCmd, { cwd: outDir, stdio: 'inherit' });

  console.log('6. Verifying server dependencies & release security hygiene...');
  const verifiedExternals = verifyServerExternalsAndProductionTree(outDir);
  console.log(`   Verified external server modules: ${verifiedExternals.join(', ')}`);

  const readmeTxt = `Career OS (SRP AI LABS) — Self-Contained Windows 11 x64 Edition
==================================================================

What is included in this package:
- Bundled portable Windows x64 Node.js 22 LTS (${zipName}, SHA-256 verified: ${expectedSha})
- Pre-installed production dependencies (node_modules/)
- Compiled Vite frontend (dist/) & Express backend (dist-server/server.mjs)
- Embedded SQLite support — NO Docker, PostgreSQL, or global Node.js required

Quick Start (Windows 11):
1. Double-click: deploy\\windows\\Setup-CareerOS.cmd
   - Works completely offline (no runtime or npm downloads required).
   - Creates unique per-PC .env encryption secrets and data\\career-os.db.
   - Binds strictly to http://127.0.0.1:3017 (or next free localhost port).
   - Creates Desktop & Start Menu shortcuts.
2. Daily Launch:
   - Double-click "Career OS" on your Desktop or Start Menu.
3. Upgrades & Uninstall:
   - Upgrades and default uninstall preserve data\\, backups\\, and .env automatically.
   - Use Uninstall-CareerOS.ps1 -RemoveUserData (or Start Menu erase shortcut) only if you want complete deletion.
`;
  fs.writeFileSync(path.join(outDir, 'START_HERE_WINDOWS.txt'), readmeTxt, 'utf-8');
  fs.writeFileSync(
    path.join(outDir, 'Setup-CareerOS.cmd'),
    `@echo off\r\ncd /d "%~dp0"\r\ncall "%~dp0deploy\\windows\\Setup-CareerOS.cmd" %*\r\n`,
    'utf-8'
  );

  if (!skipZip) {
    console.log('7. Creating portable distribution ZIP (release/CareerOS-Windows-Portable.zip)...');
    createZipFromDirContents(outDir, zipOutPath);
    const zipBytes = fs.statSync(zipOutPath).size;
    console.log(`   ZIP ready: ${zipOutPath} (${(zipBytes / (1024 * 1024)).toFixed(2)} MB)`);
  }

  console.log(`Self-contained portable package staged cleanly at: ${outDir}`);
}

main().catch((err) => {
  console.error('Windows bundle build FAILED:', err?.stack || err?.message || err);
  process.exit(1);
});
