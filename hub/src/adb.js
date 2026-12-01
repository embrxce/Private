// Thin wrapper around the adb binary. Arguments are always passed as an array
// (execFile, no shell), so device serials and text can't inject commands.
import { execFile } from 'node:child_process';

export class Adb {
  /** @param {string} bin path to adb / adb.exe */
  constructor(bin = 'adb') {
    this.bin = bin;
  }

  run(serial, args, { encoding = 'utf8', timeout = 15000 } = {}) {
    const full = serial ? ['-s', serial, ...args] : args;
    return new Promise((resolve, reject) => {
      execFile(this.bin, full, { encoding, timeout, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
        if (err) {
          err.message = `adb ${full.join(' ')}: ${stderr || err.message}`.trim();
          reject(err);
        } else resolve(stdout);
      });
    });
  }

  /** @returns {Promise<Array<{serial:string,state:string}>>} */
  async devices() {
    const out = await this.run(null, ['devices']);
    return out
      .split(/\r?\n/)
      .slice(1)
      .map((l) => l.trim().split(/\s+/))
      .filter((p) => p.length >= 2 && p[0])
      .map(([serial, state]) => ({ serial, state }));
  }

  /** For network devices (host:port, e.g. Redroid containers). */
  connect(serial) {
    return this.run(null, ['connect', serial]);
  }

  notifications(serial) {
    return this.run(serial, ['shell', 'dumpsys', 'notification', '--noredact']);
  }

  /** Raw RGBA screenshot (see frame.js), much faster than `screencap -p`. */
  screencapRaw(serial) {
    return this.run(serial, ['exec-out', 'screencap'], { encoding: 'buffer', timeout: 10000 });
  }

  tap(serial, x, y) {
    return this.run(serial, ['shell', 'input', 'tap', String(Math.round(x)), String(Math.round(y))]);
  }

  swipe(serial, x1, y1, x2, y2, ms = 250) {
    return this.run(serial, ['shell', 'input', 'swipe', ...[x1, y1, x2, y2].map((v) => String(Math.round(v))), String(Math.round(ms))]);
  }

  key(serial, keycode) {
    return this.run(serial, ['shell', 'input', 'keyevent', keycode]);
  }

  text(serial, value) {
    return this.run(serial, ['shell', 'input', 'text', escapeInputText(value)]);
  }

  /** Opens the app that posted a notification (best effort). */
  launch(serial, pkg) {
    return this.run(serial, ['shell', 'monkey', '-p', pkg, '-c', 'android.intent.category.LAUNCHER', '1']);
  }
}

/**
 * `adb shell input text` goes through the device shell, so the string must be
 * escaped for sh and spaces must be written as %s.
 */
export function escapeInputText(value) {
  return String(value)
    .replace(/[\r\n]/g, ' ')
    .replace(/([\\'"`$&|;<>()*?~!#{}\[\]^%])/g, '\\$1')
    .replace(/ /g, '%s');
}

export const KEYCODES = {
  back: 'KEYCODE_BACK',
  home: 'KEYCODE_HOME',
  recents: 'KEYCODE_APP_SWITCH',
  enter: 'KEYCODE_ENTER',
  del: 'KEYCODE_DEL',
  wake: 'KEYCODE_WAKEUP',
};
