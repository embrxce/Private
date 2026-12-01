import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';

const ID_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/i;

export function loadConfig(file = process.env.SILO_CONFIG || 'silo.config.json') {
  const path = resolve(file);
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  const base = dirname(path);
  const cfg = {
    port: Number(process.env.PORT || raw.port || 8080),
    host: process.env.HOST || raw.host || '0.0.0.0',
    adb: process.env.ADB || raw.adb || 'adb',
    pollMs: Number(raw.pollMs || 3000),
    token: process.env.SILO_TOKEN || raw.token || '',
    vapidSubject: raw.vapidSubject || 'mailto:silo@localhost',
    dataDir: resolve(base, raw.dataDir || 'data'),
    spaces: raw.spaces || [],
    // Optional override of packages whose notifications are not forwarded.
    // For an end-to-end test, drop "com.android.shell" and post one with
    // `adb shell cmd notification post -t "Title" test "Text"`.
    ignorePackages: Array.isArray(raw.ignorePackages) ? new Set(raw.ignorePackages) : undefined,
  };
  if (!cfg.token || cfg.token.length < 12) {
    throw new Error('Set a token of at least 12 characters (SILO_TOKEN env or "token" in the config).');
  }
  const ids = new Set();
  for (const s of cfg.spaces) {
    if (!ID_RE.test(s.id || '')) throw new Error(`Bad space id: ${JSON.stringify(s.id)}`);
    if (ids.has(s.id)) throw new Error(`Duplicate space id: ${s.id}`);
    if (!s.serial) throw new Error(`Space ${s.id} needs an adb "serial" (e.g. emulator-5554)`);
    ids.add(s.id);
    s.name ||= s.id;
  }
  return cfg;
}
