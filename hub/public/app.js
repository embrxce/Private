// Silo PWA: spaces list, notification feed, remote screen, Web Push subscription.
const $ = (id) => document.getElementById(id);
const TOKEN_KEY = 'silo.token';

let token = '';
try { token = localStorage.getItem(TOKEN_KEY) || ''; } catch {}

async function api(path, { method = 'GET', body, raw = false } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  if (res.status === 401) {
    showLogin('Неверный пароль');
    throw new Error('unauthorized');
  }
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
  return raw ? res : res.json();
}

function show(section) {
  for (const id of ['login', 'home', 'space']) $(id).hidden = id !== section;
  $('back').hidden = section !== 'space';
  $('bell').hidden = section === 'login';
}

function showLogin(err = '') {
  show('login');
  $('login-err').textContent = err;
  $('title').textContent = 'Silo';
}

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  token = $('token').value.trim();
  try { localStorage.setItem(TOKEN_KEY, token); } catch {}
  route();
});

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ago = (t) => {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'только что';
  if (s < 3600) return `${Math.floor(s / 60)} мин назад`;
  if (s < 86400) return `${Math.floor(s / 3600)} ч назад`;
  return new Date(t).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

function renderFeed(el, items, withSpace) {
  el.innerHTML = items.length
    ? items.slice(0, 50).map((n) => `
      <li class="click" data-space="${esc(n.space)}" data-pkg="${esc(n.pkg)}">
        <div>
          <div class="t">${esc(n.title || n.pkg)}</div>
          <div>${esc(n.text)}</div>
          <div class="meta">${withSpace ? `${esc(n.spaceName)} · ` : ''}${esc(n.pkg)} · ${ago(n.at)}</div>
        </div>
      </li>`).join('')
    : '<li class="empty">Пока пусто</li>';
}

function openFromFeed(e) {
  const li = e.target.closest('li[data-space]');
  if (li) location.hash = `space=${encodeURIComponent(li.dataset.space)}&open=${encodeURIComponent(li.dataset.pkg)}`;
}
$('feed').addEventListener('click', openFromFeed);
$('space-feed').addEventListener('click', openFromFeed);

// ---------- home ----------
let homeTimer = null;
async function renderHome() {
  show('home');
  $('title').textContent = 'Silo';
  updatePushCard();
  const load = async () => {
    const [spaces, feed] = await Promise.all([api('/spaces'), api('/notifications')]);
    $('spaces').innerHTML = spaces.length
      ? spaces.map((s) => `
        <li class="click" data-id="${esc(s.id)}">
          <span class="dot ${s.online ? 'on' : ''}"></span>
          <div><div class="t">${esc(s.name)}</div><div class="meta">${s.online ? 'на связи' : 'не отвечает'}</div></div>
        </li>`).join('')
      : '<li class="empty">Нет пространств в конфиге</li>';
    renderFeed($('feed'), feed, true);
  };
  await load();
  clearInterval(homeTimer);
  homeTimer = setInterval(() => !document.hidden && load().catch(() => {}), 5000);
}
$('spaces').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-id]');
  if (li) location.hash = `space=${encodeURIComponent(li.dataset.id)}`;
});

// ---------- space ----------
let current = null;
let frameUrl = null;
let screenLoop = 0;
let device = { w: 0, h: 0 }; // real device pixels; the frame itself is downscaled

async function renderSpace(id, openPkg) {
  show('space');
  clearInterval(homeTimer);
  const spaces = await api('/spaces');
  const sp = spaces.find((s) => s.id === id);
  if (!sp) { location.hash = ''; return; }
  current = sp;
  $('title').textContent = sp.name;
  $('screen-msg').textContent = '';
  if (openPkg) await api(`/spaces/${encodeURIComponent(id)}/open`, { method: 'POST', body: { pkg: openPkg } }).catch(() => {});
  api(`/notifications?space=${encodeURIComponent(id)}`).then((f) => renderFeed($('space-feed'), f, false)).catch(() => {});
  startScreen(++screenLoop);
}

async function startScreen(loopId) {
  while (loopId === screenLoop && current) {
    if (document.hidden) { await sleep(1000); continue; }
    try {
      const w = Math.round(Math.min(window.innerWidth * (window.devicePixelRatio || 1), 720));
      const res = await api(`/spaces/${encodeURIComponent(current.id)}/screen?w=${w}`, { raw: true });
      device = { w: Number(res.headers.get('X-Device-Width')) || 0, h: Number(res.headers.get('X-Device-Height')) || 0 };
      const url = URL.createObjectURL(await res.blob());
      if (loopId !== screenLoop) { URL.revokeObjectURL(url); break; }
      $('screen').src = url;
      if (frameUrl) URL.revokeObjectURL(frameUrl);
      frameUrl = url;
      $('screen-msg').textContent = '';
    } catch (e) {
      $('screen-msg').textContent = `Экран недоступен: ${e.message}`;
      await sleep(2000);
    }
    await sleep(120);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Touch: short press = tap, drag = swipe. Coordinates map to device pixels.
let down = null;
const toDevice = (e) => {
  const img = $('screen');
  const r = img.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) / r.width) * (device.w || img.naturalWidth),
    y: ((e.clientY - r.top) / r.height) * (device.h || img.naturalHeight),
  };
};
$('screen').addEventListener('pointerdown', (e) => {
  if (!$('screen').naturalWidth) return;
  e.preventDefault();
  down = { ...toDevice(e), t: Date.now() };
});
$('screen').addEventListener('pointerup', (e) => {
  if (!down || !current) return;
  const up = toDevice(e);
  const id = encodeURIComponent(current.id);
  const dist = Math.hypot(up.x - down.x, up.y - down.y);
  const ms = Date.now() - down.t;
  const p = dist < 20
    ? api(`/spaces/${id}/tap`, { method: 'POST', body: { x: up.x, y: up.y } })
    : api(`/spaces/${id}/swipe`, { method: 'POST', body: { x1: down.x, y1: down.y, x2: up.x, y2: up.y, ms: Math.max(100, Math.min(ms, 1500)) } });
  p.catch((err) => ($('screen-msg').textContent = err.message));
  down = null;
});
$('screen').addEventListener('pointercancel', () => (down = null));

document.querySelectorAll('[data-key]').forEach((b) =>
  b.addEventListener('click', () => current && api(`/spaces/${encodeURIComponent(current.id)}/key`, { method: 'POST', body: { key: b.dataset.key } }).catch(() => {})),
);
$('text-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = $('text').value;
  if (!text || !current) return;
  await api(`/spaces/${encodeURIComponent(current.id)}/text`, { method: 'POST', body: { text } }).catch(() => {});
  $('text').value = '';
});
$('back').addEventListener('click', () => (location.hash = ''));

// ---------- push ----------
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;

async function updatePushCard() {
  const card = $('push-card');
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    card.hidden = false;
    $('push-on').hidden = true;
    $('push-text').textContent = isIOS && !standalone
      ? 'На iPhone уведомления работают только из приложения: нажми «Поделиться» → «На экран Домой», потом открой Silo с иконки.'
      : 'Этот браузер не поддерживает push-уведомления. Нужен HTTPS-адрес хаба.';
    return;
  }
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  card.hidden = false;
  $('push-on').hidden = Boolean(sub);
  $('push-test').hidden = !sub;
  $('push-text').textContent = sub ? 'Уведомления включены на этом устройстве.' : 'Включи уведомления, чтобы получать пуши из пространств.';
}

$('push-on').addEventListener('click', async () => {
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('Разрешение не выдано');
    const { vapidPublicKey } = await api('/config');
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(vapidPublicKey) });
    await api('/subscribe', { method: 'POST', body: { subscription: sub.toJSON(), label: navigator.platform || '' } });
    updatePushCard();
  } catch (e) {
    $('push-text').textContent = `Не получилось: ${e.message}`;
  }
});
$('push-test').addEventListener('click', () => api('/test-push', { method: 'POST' }).catch(() => {}));
$('bell').addEventListener('click', () => (location.hash = ''));

function b64ToBytes(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

// ---------- routing ----------
function route() {
  if (!token) return showLogin();
  const params = new URLSearchParams(location.hash.slice(1));
  const space = params.get('space');
  if (space) {
    const open = params.get('open');
    if (open) history.replaceState(null, '', `#space=${encodeURIComponent(space)}`);
    renderSpace(space, open).catch(() => {});
  } else {
    current = null;
    screenLoop++;
    renderHome().catch(() => {});
  }
}
window.addEventListener('hashchange', route);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
route();
