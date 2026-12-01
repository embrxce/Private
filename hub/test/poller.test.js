import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Poller } from '../src/poller.js';

const rec = (id, title, text) => `    NotificationRecord(0x0${id}: pkg=com.riotgames.mobile user=UserHandle{0} id=${id} tag=null importance=4 key=0|com.riotgames.mobile|${id}|null|10190: Notification(channel=x pri=1 flags=0x10))
      extras={
        android.title=String (${title})
        android.text=String (${text})
      }`;
const dump = (...recs) => `Current Notification Manager state:\n  Notification List:\n${recs.join('\n')}\n`;

function fakeAdb(outputs) {
  let i = 0;
  return { notifications: async () => { const o = outputs[Math.min(i++, outputs.length - 1)]; if (o instanceof Error) throw o; return o; } };
}
const quiet = { info() {}, warn() {}, error() {} };

test('first poll primes, later polls emit only new or changed notifications', async () => {
  const got = [];
  const p = new Poller({
    adb: fakeAdb([
      dump(rec(1, 'old', 'already there')),
      dump(rec(1, 'old', 'already there'), rec(2, 'Вход', 'подтвердите')),
      dump(rec(1, 'old', 'already there'), rec(2, 'Вход', 'подтвердите')),
      dump(rec(1, 'old', 'updated text')),
    ]),
    spaces: [{ id: 's1', name: 'S1', serial: 'emulator-5554' }],
    onNotification: (s, n) => got.push(`${s.id}:${n.title}:${n.text}`),
    log: quiet,
  });
  for (let i = 0; i < 4; i++) await p.pollAll();
  assert.deepEqual(got, ['s1:Вход:подтвердите', 's1:old:updated text']);
});

test('adb failure marks space offline without throwing', async () => {
  const p = new Poller({
    adb: fakeAdb([new Error('device offline'), dump(rec(1, 'a', 'b'))]),
    spaces: [{ id: 's1', name: 'S1', serial: 'x' }],
    onNotification: () => {},
    log: quiet,
  });
  await p.pollAll();
  assert.equal(p.status('s1').online, false);
  await p.pollAll();
  assert.equal(p.status('s1').online, true);
});

test('ignorePackages override lets shell test notifications through', async () => {
  const shell = (id) => `    NotificationRecord(0x0${id}: pkg=com.android.shell user=UserHandle{0} id=${id} tag=test importance=3 key=0|com.android.shell|${id}|test|2000: Notification(channel=x pri=0 flags=0x10))
      extras={
        android.title=String (Title)
        android.text=String (Text)
      }`;
  const outputs = [dump(), dump(shell(9))];
  const run = async (ignorePackages) => {
    const got = [];
    const p = new Poller({ adb: fakeAdb(outputs), spaces: [{ id: 's', name: 'S', serial: 'x' }], onNotification: (s, n) => got.push(n.pkg), log: quiet, ignorePackages });
    await p.pollAll();
    await p.pollAll();
    return got;
  };
  assert.deepEqual(await run(undefined), []);
  assert.deepEqual(await run(new Set(['android'])), ['com.android.shell']);
});
