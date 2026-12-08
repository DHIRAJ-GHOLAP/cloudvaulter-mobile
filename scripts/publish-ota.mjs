#!/usr/bin/env node
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist-ota');
const zipPath = path.join(rootDir, 'dist-ota.zip');

function loadLocalKey() {
  if (process.env.OTA_PUBLISH_KEY) return process.env.OTA_PUBLISH_KEY.trim();
  const envFile = path.join(rootDir, '.env.ota.local');
  if (!fs.existsSync(envFile)) return '';
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (trimmed.startsWith('OTA_PUBLISH_KEY=')) {
      return trimmed.slice('OTA_PUBLISH_KEY='.length).replace(/^["']|["']$/g, '').trim();
    }
  }
  return '';
}

const args = process.argv.slice(2);
let notes = '';
let channel = 'production';
let platform = 'android';
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--notes' && args[i + 1]) notes = args[++i];
  else if (args[i] === '--channel' && args[i + 1]) channel = args[++i];
  else if (args[i] === '--platform' && args[i + 1]) platform = args[++i];
  else if (!args[i].startsWith('--') && !notes) notes = args[i];
}

const appConfig = JSON.parse(fs.readFileSync(path.join(rootDir, 'app.json'), 'utf8')).expo;
const runtimeVersion = String(appConfig.runtimeVersion || '1.0.0');
const appVersion = String(appConfig.version || '1.0.5');
const apiBase = String(appConfig.extra?.apiBaseUrl || 'https://api.cloudvaulter.space').replace(/\/$/, '');
const publishUrl = `${apiBase}/api/v1/mobile/updates/publish`;

const otaKey = loadLocalKey();
if (!otaKey) {
  console.error('Missing OTA_PUBLISH_KEY in environment or .env.ota.local');
  process.exit(1);
}

console.log(`Exporting ${platform} OTA bundle (runtime=${runtimeVersion}, version=${appVersion}, channel=${channel})...`);
fs.rmSync(distDir, { recursive: true, force: true });
fs.rmSync(zipPath, { force: true });

execSync(`npx expo export --platform ${platform} --output-dir "${distDir}"`, {
  cwd: rootDir,
  stdio: 'inherit',
});

execSync(
  `python3 -c "import zipfile, pathlib, sys; src=pathlib.Path(sys.argv[1]); zf=zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED); [zf.write(p, p.relative_to(src).as_posix()) for p in src.rglob('*') if p.is_file()]; zf.close()" "${distDir}" "${zipPath}"`,
  { cwd: rootDir, stdio: 'inherit' }
);

const zipBuffer = fs.readFileSync(zipPath);
const form = new FormData();
form.append('bundle_zip', new Blob([zipBuffer], { type: 'application/zip' }), 'dist-ota.zip');
form.append('runtime_version', runtimeVersion);
form.append('app_version', appVersion);
form.append('platform', platform);
form.append('channel', channel);
form.append('notes', notes || `OTA update published ${new Date().toISOString()}`);

console.log(`Uploading ${(zipBuffer.length / (1024 * 1024)).toFixed(2)} MiB bundle to ${publishUrl}...`);
const res = await fetch(publishUrl, {
  method: 'POST',
  headers: { 'X-OTA-Key': otaKey },
  body: form,
});

const text = await res.text();
fs.rmSync(distDir, { recursive: true, force: true });
fs.rmSync(zipPath, { force: true });

if (!res.ok) {
  console.error(`Publish failed (${res.status}): ${text}`);
  process.exit(1);
}

console.log('OTA Published:', text);
