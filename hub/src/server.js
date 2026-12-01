import express from 'express';
import { timingSafeEqual, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { loadConfig } from './config.js';
import { Adb, KEYCODES } from './adb.js';
import { Store } from './store.js';
import { loadVapidKeys, Pusher } from './push.js';
import { Poller } from './poller.js';
import { rawToJpeg } from './frame.js';

const PKG_RE = /^[a-zA-Z][\w]*(\.[a-zA-Z_][\w]*)+$/;

export function createApp({ cfg, adb, store, pusher, poller }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));
  app.use(express.static(join(fileURLToPath(new URL('.', import.meta.url)), '..', 'public')));

  const sha = (v) => createHash('sha256').update(v).digest();
  const users = cfg.users.map((u) => ({ ...u, hash: sha(u.token), allowed: new Set(u.spaces) }));
  const api = express.Router();
  api.use((req, res, next) => {
    const m = /^Bearer (.+)$/.exec(req.get('authorization') || '');
    const given = sha(m ? m[1] : '');
    // Compare against every user so timing doesn't reveal which one matched.
    let user = null;
    for (const u of users) if (timingSafeEqual(given, u.hash)) user = u;
    if (!m || !user) return res.status(401).json({ error: 'unauthorized' });
    req.user = user;
    next();
  });

  const spaceById = new Map(cfg.spaces.map((s) => [s.id, s]));
  const withSpace = (handler) => async (req, res) => {
    const space = spaceById.get(req.params.id);
    if (!space || !req.user.allowed.has(space.id)) return res.status(404).json({ error: 'no such space' });
    try {
      await handler(space, req, res);
    } catch (e) {
      res.status(502).json({ error: e.message });
    }
  };
  const num = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 10000) throw new Error('bad coordinate');
    return n;
  };

  api.get('/config', (req, res) => res.json({ vapidPublicKey: pusher.publicKey }));
  api.get('/me', (req, res) => res.json({ name: req.user.name }));
  api.get('/spaces', (req, res) =>
    res.json(
      cfg.spaces
        .filter((s) => req.user.allowed.has(s.id))
        .map((s) => ({ id: s.id, name: s.name, ...(poller.status(s.id) || {}) })),
    ),
  );
  api.get('/notifications', (req, res) =>
    res.json(store.notifications(req.query.space).filter((n) => req.user.allowed.has(n.space))),
  );

  api.post('/subscribe', (req, res) => {
    const sub = req.body?.subscription;
    if (!sub?.endpoint || !/^https:\/\//.test(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) {
      return res.status(400).json({ error: 'bad subscription' });
    }
    store.addSubscription(
      { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } },
      String(req.body.label || '').slice(0, 60),
      req.user.name,
    );
    res.json({ ok: true });
  });
  api.post('/unsubscribe', (req, res) => {
    store.removeSubscription(String(req.body?.endpoint || ''));
    res.json({ ok: true });
  });
  api.post('/test-push', async (req, res) => {
    const mine = (sub) => (sub.user || 'owner') === req.user.name;
    await pusher.sendAll({ title: 'Silo', body: 'Тестовое уведомление: всё работает', tag: 'silo-test', url: '/' }, mine);
    res.json({ ok: true, devices: store.subscriptions.filter(mine).length });
  });

  api.get('/spaces/:id/screen', withSpace(async (space, req, res) => {
    const maxWidth = Math.min(Math.max(Number(req.query.w) || 540, 240), 1080);
    const quality = Math.min(Math.max(Number(req.query.q) || 60, 30), 90);
    const { jpeg, width, height } = await rawToJpeg(await adb.screencapRaw(space.serial), { maxWidth, quality });
    // The phone maps taps back to device pixels with these headers.
    res.set({ 'Cache-Control': 'no-store', 'X-Device-Width': String(width), 'X-Device-Height': String(height) }).type('jpeg').send(jpeg);
  }));
  api.post('/spaces/:id/tap', withSpace(async (space, req, res) => {
    await adb.tap(space.serial, num(req.body.x), num(req.body.y));
    res.json({ ok: true });
  }));
  api.post('/spaces/:id/swipe', withSpace(async (space, req, res) => {
    const { x1, y1, x2, y2, ms = 250 } = req.body;
    await adb.swipe(space.serial, num(x1), num(y1), num(x2), num(y2), Math.min(num(ms), 3000));
    res.json({ ok: true });
  }));
  api.post('/spaces/:id/key', withSpace(async (space, req, res) => {
    const code = KEYCODES[req.body.key];
    if (!code) return res.status(400).json({ error: 'unknown key' });
    await adb.key(space.serial, code);
    res.json({ ok: true });
  }));
  api.post('/spaces/:id/text', withSpace(async (space, req, res) => {
    const text = String(req.body.text || '').slice(0, 500);
    if (text) await adb.text(space.serial, text);
    res.json({ ok: true });
  }));
  api.post('/spaces/:id/open', withSpace(async (space, req, res) => {
    const pkg = String(req.body.pkg || '');
    if (!PKG_RE.test(pkg)) return res.status(400).json({ error: 'bad package' });
    await adb.key(space.serial, KEYCODES.wake).catch(() => {});
    await adb.launch(space.serial, pkg);
    res.json({ ok: true });
  }));

  app.use('/api', api);
  return app;
}

async function main() {
  const cfg = loadConfig();
  const adb = new Adb(cfg.adb);
  const store = new Store(join(cfg.dataDir, 'store.json'));
  const pusher = new Pusher({ keys: loadVapidKeys(join(cfg.dataDir, 'vapid.json')), subject: cfg.vapidSubject, store });
  const allowedBy = new Map(cfg.users.map((u) => [u.name, new Set(u.spaces)]));
  const poller = new Poller({
    adb,
    spaces: cfg.spaces,
    intervalMs: cfg.pollMs,
    ignorePackages: cfg.ignorePackages,
    onNotification: async (space, n) => {
      const item = { space: space.id, spaceName: space.name, pkg: n.pkg, title: n.title, text: n.text, at: Date.now(), key: n.key };
      store.addNotification(item);
      console.info(`[${space.id}] ${n.pkg}: ${n.title}`);
      await pusher.sendAll({
        title: `${space.name} · ${n.title || n.pkg}`,
        body: n.text,
        tag: `${space.id}|${n.key}`,
        url: `/#space=${encodeURIComponent(space.id)}`,
        space: space.id,
        pkg: n.pkg,
      }, (sub) => allowedBy.get(sub.user || 'owner')?.has(space.id));
    },
  });
  const app = createApp({ cfg, adb, store, pusher, poller });
  app.listen(cfg.port, cfg.host, () => {
    console.info(`Silo hub on http://${cfg.host}:${cfg.port} — ${cfg.spaces.length} space(s)`);
    poller.start();
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
