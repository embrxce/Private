// Web Push (VAPID). Delivery goes through the browser vendor's push service:
// Apple on iPhone, Google on Android. No Telegram or other messenger involved.
import webpush from 'web-push';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function loadVapidKeys(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    const keys = webpush.generateVAPIDKeys();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(keys, null, 2));
    return keys;
  }
}

export class Pusher {
  constructor({ keys, subject, store, log = console }) {
    this.store = store;
    this.log = log;
    this.publicKey = keys.publicKey;
    webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);
  }

  /** @param {(sub) => boolean} [filter] which subscriptions get it (e.g. users allowed to see a space) */
  async sendAll(payload, filter = () => true) {
    const body = JSON.stringify(payload);
    const subs = this.store.subscriptions.filter(filter);
    if (!subs.length) {
      this.log.warn('push skipped: no subscribed phone for this notification yet (press "Включить уведомления" in the app)');
      return;
    }
    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(sub, body, { TTL: 3600, urgency: 'high' });
        } catch (e) {
          // 404/410: the phone unsubscribed or the app was removed.
          if (e.statusCode === 404 || e.statusCode === 410) this.store.removeSubscription(sub.endpoint);
          else this.log.warn(`push to ${sub.label || 'device'} failed: ${e.statusCode || ''} ${e.message}`);
        }
      }),
    );
    this.log.info(`push sent to ${subs.length} device(s): ${payload.title}`);
  }
}
