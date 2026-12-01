import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';

const cfg = {
  spaces: [{ id: 'riot', name: 'Riot', serial: 'a' }, { id: 'max', name: 'Max', serial: 'b' }],
  users: [
    { name: 'owner', token: 'owner-token-123', spaces: ['riot', 'max'] },
    { name: 'girl', token: 'girl-token-12345', spaces: ['max'] },
  ],
};
const notes = [{ space: 'riot', title: 'r' }, { space: 'max', title: 'm' }];
const calls = [];
const app = createApp({
  cfg,
  adb: { tap: async (serial) => calls.push(serial) },
  store: { notifications: () => notes, subscriptions: [], addSubscription: () => {} },
  pusher: { publicKey: 'k', sendAll: async () => {} },
  poller: { status: () => ({ online: true }) },
});

async function withServer(fn) {
  const srv = app.listen(0);
  await new Promise((r) => srv.once('listening', r));
  try {
    await fn(`http://127.0.0.1:${srv.address().port}/api`);
  } finally {
    srv.close();
  }
}
const get = (base, path, token) => fetch(base + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });

test('each user sees and controls only their spaces', () =>
  withServer(async (base) => {
    assert.equal((await get(base, '/spaces')).status, 401);
    assert.equal((await get(base, '/spaces', 'wrong-token-0000')).status, 401);
    assert.deepEqual((await (await get(base, '/spaces', 'girl-token-12345')).json()).map((s) => s.id), ['max']);
    assert.deepEqual((await (await get(base, '/spaces', 'owner-token-123')).json()).map((s) => s.id), ['riot', 'max']);
    assert.deepEqual((await (await get(base, '/notifications', 'girl-token-12345')).json()).map((n) => n.title), ['m']);
    const tap = (token, id) => fetch(`${base}/spaces/${id}/tap`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{"x":1,"y":2}' });
    assert.equal((await tap('girl-token-12345', 'riot')).status, 404);
    assert.equal((await tap('girl-token-12345', 'max')).status, 200);
    assert.deepEqual(calls, ['b']);
  }));
