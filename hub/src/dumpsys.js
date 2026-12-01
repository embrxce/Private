// Parses the output of `adb shell dumpsys notification --noredact`
// into a list of notifications the user would see in the shade.

const FLAG_ONGOING_EVENT = 0x2;
const FLAG_FOREGROUND_SERVICE = 0x40;
const FLAG_GROUP_SUMMARY = 0x200;

// Packages whose notifications are system noise, not something to forward.
export const DEFAULT_IGNORED_PACKAGES = new Set([
  'android',
  'com.android.systemui',
  'com.android.shell',
  'com.android.providers.downloads',
  // Play Store's own messages (Play Protect, app updates) are noise for the phone.
  'com.android.vending',
]);

const RECORD_RE = /^\s*NotificationRecord\(0x[0-9a-f]+:\s*pkg=(\S+)\s+user=UserHandle\{(-?\d+)\}\s+id=(-?\d+)\s+tag=(\S+)\s+.*?key=(\S+?)(?::\s+Notification\(|\s|$)/i;
const FLAGS_RE = /\bflags=(0x[0-9a-f]+)/i;
const EXTRA_RE = /^\s*(android\.(?:title|text|bigText|subText))=(?:\w+(?:\[\])?\s*)?\((.*)\)\s*$/;
const WHEN_RE = /\bwhen=(\d{10,})/;
const POSTED_RE = /\b(?:mCreationTimeMs|mPostTimeMs|mPostTime|postTime)=(\d{10,})/;

/**
 * @param {string} text raw dumpsys output
 * @returns {Array<{key:string, pkg:string, user:number, id:number, tag:string|null,
 *   flags:number, title:string, text:string, when:number|null}>}
 */
export function parseNotifications(text) {
  const lines = text.split(/\r?\n/);
  const out = [];
  let cur = null;

  const flush = () => {
    if (cur) out.push(cur);
    cur = null;
  };

  for (const line of lines) {
    const rec = RECORD_RE.exec(line);
    if (rec) {
      flush();
      cur = {
        key: rec[5],
        pkg: rec[1],
        user: Number(rec[2]),
        id: Number(rec[3]),
        tag: rec[4] === 'null' ? null : rec[4],
        flags: 0,
        title: '',
        text: '',
        bigText: '',
        when: null,
      };
      const f = FLAGS_RE.exec(line);
      if (f) cur.flags = parseInt(f[1], 16);
      continue;
    }
    if (!cur) continue;

    // A new top-level section ends the current record list.
    if (/^\S/.test(line) && line.trim() !== '') {
      flush();
      continue;
    }

    if (!cur.flags) {
      const f = FLAGS_RE.exec(line);
      if (f && /Notification\(/.test(line)) cur.flags = parseInt(f[1], 16);
    }
    const ex = EXTRA_RE.exec(line);
    if (ex) {
      const name = ex[1].slice('android.'.length);
      if (name === 'title' && !cur.title) cur.title = ex[2];
      else if (name === 'text' && !cur.text) cur.text = ex[2];
      else if (name === 'bigText' && !cur.bigText) cur.bigText = ex[2];
      continue;
    }
    if (cur.when === null) {
      const p = POSTED_RE.exec(line);
      if (p) cur.when = Number(p[1]);
      else {
        const w = WHEN_RE.exec(line);
        if (w) cur.when = Number(w[1]);
      }
    }
  }
  flush();

  // dumpsys can list the same record twice (e.g. in history sections); keep the first.
  const seen = new Set();
  return out
    .map(({ bigText, ...n }) => ({ ...n, text: bigText.length > n.text.length ? bigText : n.text }))
    .filter((n) => {
      if (seen.has(n.key)) return false;
      seen.add(n.key);
      return true;
    });
}

/** True for notifications worth forwarding to the phone. */
export function isUserFacing(n, ignored) {
  // Safe as a bare Array#filter callback, where the 2nd argument is an index.
  if ((ignored instanceof Set ? ignored : DEFAULT_IGNORED_PACKAGES).has(n.pkg)) return false;
  if (n.flags & (FLAG_ONGOING_EVENT | FLAG_FOREGROUND_SERVICE | FLAG_GROUP_SUMMARY)) return false;
  return Boolean(n.title || n.text);
}

/** Stable fingerprint: the same key with new content counts as a new notification. */
export function fingerprint(n) {
  return `${n.key}\u0000${n.title}\u0000${n.text}`;
}
