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
  const ids = new Set();
  for (const s of cfg.spaces) {
    if (!ID_RE.test(s.id || '')) throw new Error(`Bad space id: ${JSON.stringify(s.id)}`);
    if (ids.has(s.id)) throw new Error(`Duplicate space id: ${s.id}`);
    if (!s.serial) throw new Error(`Space ${s.id} needs an adb "serial" (e.g. emulator-5554)`);
    ids.add(s.id);
    s.name ||= s.id;
  }

  // People: each has their own password and sees only their spaces.
  // The top-level "token" stays as an owner login with access to everything.
  cfg.users = [];
  if (cfg.token) cfg.users.push({ name: 'owner', token: cfg.token, spaces: [...ids] });
  for (const u of raw.users || []) {
    if (!ID_RE.test(u.name || '')) throw new Error(`Bad user name: ${JSON.stringify(u.name)}`);
    const spaces = u.spaces === '*' ? [...ids] : u.spaces || [];
    for (const id of spaces) if (!ids.has(id)) throw new Error(`User ${u.name}: unknown space ${id}`);
    cfg.users.push({ name: u.name, token: u.token || '', spaces });
  }
  if (!cfg.users.length) throw new Error('Set "token" or add "users" to the config.');
  const tokens = new Set();
  for (const u of cfg.users) {
    if (!u.token || u.token.length < 12) throw new Error(`User ${u.name}: token must be at least 12 characters.`);
    if (tokens.has(u.token)) throw new Error(`User ${u.name}: token is used by another user.`);
    tokens.add(u.token);
  }
  return cfg;
}
