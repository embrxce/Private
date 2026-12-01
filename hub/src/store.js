// Tiny JSON-file store: push subscriptions and recent notifications.
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';

export class Store {
  constructor(file, { maxNotifications = 300 } = {}) {
    this.file = file;
    this.max = maxNotifications;
    this.data = { subscriptions: [], notifications: [] };
    try {
      this.data = { ...this.data, ...JSON.parse(readFileSync(file, 'utf8')) };
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
  }

  save() {
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    renameSync(tmp, this.file);
  }

  get subscriptions() {
    return this.data.subscriptions;
  }

  addSubscription(sub, label = '', user = 'owner') {
    this.data.subscriptions = this.data.subscriptions.filter((s) => s.endpoint !== sub.endpoint);
    this.data.subscriptions.push({ ...sub, label, user, addedAt: Date.now() });
    this.save();
  }

  removeSubscription(endpoint) {
    const before = this.data.subscriptions.length;
    this.data.subscriptions = this.data.subscriptions.filter((s) => s.endpoint !== endpoint);
    if (this.data.subscriptions.length !== before) this.save();
  }

  addNotification(n) {
    this.data.notifications.unshift(n);
    this.data.notifications.length = Math.min(this.data.notifications.length, this.max);
    this.save();
  }

  notifications(spaceId) {
    return spaceId ? this.data.notifications.filter((n) => n.space === spaceId) : this.data.notifications;
  }
}
