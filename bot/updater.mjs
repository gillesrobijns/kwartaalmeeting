// Self-update: every 10 minutes the bot compares its files with pipeline/club/code, where the laptop
// puts a new version (whatsapp-bot/deploy_bot.py, over the signed channel of pipeline.mjs). Changed files are
// checked against the manifest hash, syntax-checked, written, and the bot restarts (systemd brings it back).

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { CLUB_DIR } from './clubdata.mjs';

const CODE = join(CLUB_DIR, 'code');
const ALLOWED = new Set(['bot.mjs', 'clubdata.mjs', 'updater.mjs', 'pricewatch.mjs', 'persona.md', 'package.json', 'claude_strategie.md', 'tickers.json',
  'trader.mjs', 'autopost.mjs', 'pdf.mjs', 'universe.json', 'invoer.mjs', 'invoer_config.json', 'models.json', 'kanalen.mjs', 'pipeline.mjs']);
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

export async function checkForUpdate(dir, log = console.log) {
  if (!existsSync(join(CODE, 'manifest.json'))) return false;   // nothing sent yet
  const manifest = JSON.parse(readFileSync(join(CODE, 'manifest.json'), 'utf8'));
  const changed = (manifest.files || []).filter((f) => {
    if (!ALLOWED.has(f.name)) return false;
    const p = join(dir, f.name);
    return !existsSync(p) || sha(readFileSync(p)) !== f.sha256;
  });
  if (!changed.length) return false;

  const tmp = mkdtempSync(join(tmpdir(), 'kwartaal-update-'));
  const downloads = [];
  for (const f of changed) {
    const buf = readFileSync(join(CODE, f.name));
    if (sha(buf) !== f.sha256) throw new Error(`${f.name}: hash does not match manifest (half sent?)`);
    if (f.name.endsWith('.mjs')) {                       // never install code that does not parse
      const t = join(tmp, f.name);
      writeFileSync(t, buf);
      execFileSync(process.execPath, ['--check', t]);
    }
    downloads.push([f, buf]);
  }
  for (const [f, buf] of downloads) writeFileSync(join(dir, f.name), buf);
  if (downloads.some(([f]) => f.name === 'package.json')) {
    execFileSync(join(dirname(process.execPath), 'npm'), ['install', '--omit=dev', '--no-audit', '--no-fund'], { cwd: dir, stdio: 'inherit' });
  }
  log(`updated to ${manifest.version}: ${downloads.map(([f]) => f.name).join(', ')}`);
  return true;
}
