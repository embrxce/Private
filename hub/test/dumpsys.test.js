import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseNotifications, isUserFacing, fingerprint } from '../src/dumpsys.js';

const sample = readFileSync(new URL('./fixtures/dumpsys-a14.txt', import.meta.url), 'utf8');

test('parses every NotificationRecord', () => {
  const all = parseNotifications(sample);
  assert.equal(all.length, 4);
  const riot = all[0];
  assert.equal(riot.pkg, 'com.riotgames.mobile');
  assert.equal(riot.key, '0|com.riotgames.mobile|1001|null|10190');
  assert.equal(riot.id, 1001);
  assert.equal(riot.tag, null);
  assert.equal(riot.flags, 0x10);
  assert.equal(riot.title, 'Подтвердите вход');
  assert.equal(riot.text, 'Новый вход в аккаунт Player#EUW');
  assert.equal(riot.when, 1764581234567);
});

test('prefers bigText when it is longer, keeps tag', () => {
  const max = parseNotifications(sample)[1];
  assert.equal(max.tag, 'chat:42');
  assert.equal(max.key, '0|ru.oneme.app|7|chat:42|10201');
  assert.equal(max.title, 'Мама');
  assert.equal(max.text, 'Привет, как дела? Позвони, когда сможешь');
});

test('filters ongoing and system notifications', () => {
  const visible = parseNotifications(sample).filter(isUserFacing).map((n) => n.pkg);
  assert.deepEqual(visible, ['com.riotgames.mobile', 'ru.oneme.app']);
});

test('handles CRLF output from Windows adb and empty input', () => {
  assert.equal(parseNotifications(sample.replace(/\n/g, '\r\n')).length, 4);
  assert.deepEqual(parseNotifications(''), []);
});

test('fingerprint changes when content changes', () => {
  const [a] = parseNotifications(sample);
  assert.notEqual(fingerprint(a), fingerprint({ ...a, text: 'другое' }));
});
