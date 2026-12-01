// Polls each space for notifications and reports the ones that are new.
import { parseNotifications, isUserFacing, fingerprint, DEFAULT_IGNORED_PACKAGES } from './dumpsys.js';

export class Poller {
  /**
   * @param {{adb: import('./adb.js').Adb, spaces: Array<{id:string,name:string,serial:string}>,
   *   intervalMs?: number, onNotification: (space, n) => void|Promise<void>, log?: Console}} opts
   */
  constructor({ adb, spaces, intervalMs = 3000, onNotification, log = console, ignorePackages = DEFAULT_IGNORED_PACKAGES }) {
    Object.assign(this, { adb, spaces, intervalMs, onNotification, log, ignorePackages });
    /** @type {Map<string, {seen:Set<string>, primed:boolean, online:boolean, error:string|null}>} */
    this.state = new Map(spaces.map((s) => [s.id, { seen: new Set(), primed: false, online: false, error: null }]));
    this.timer = null;
  }

  start() {
    const loop = async () => {
      await this.pollAll();
      this.timer = setTimeout(loop, this.intervalMs);
    };
    loop();
  }

  stop() {
    clearTimeout(this.timer);
  }

  status(id) {
    const s = this.state.get(id);
    return s ? { online: s.online, error: s.error } : null;
  }

  pollAll() {
    return Promise.all(this.spaces.map((space) => this.pollOne(space)));
  }

  async pollOne(space) {
    const st = this.state.get(space.id);
    let raw;
    try {
      raw = await this.adb.notifications(space.serial);
    } catch (e) {
      if (st.online || st.error === null) this.log.warn(`[${space.id}] offline: ${e.message}`);
      st.online = false;
      st.error = e.message;
      // Network devices (Redroid) drop off after restarts; reconnect for the next poll.
      if (space.serial.includes(':') && this.adb.connect) await this.adb.connect(space.serial).catch(() => {});
      return;
    }
    if (!st.online) this.log.info(`[${space.id}] online`);
    st.online = true;
    st.error = null;

    const current = parseNotifications(raw).filter((n) => isUserFacing(n, this.ignorePackages));
    const fps = new Set(current.map(fingerprint));
    const fresh = st.primed ? current.filter((n) => !st.seen.has(fingerprint(n))) : [];
    // The first successful poll only records what is already in the shade,
    // so restarting the hub doesn't resend old notifications.
    st.seen = fps;
    st.primed = true;
    for (const n of fresh) {
      try {
        await this.onNotification(space, n);
      } catch (e) {
        this.log.error(`[${space.id}] handler failed: ${e.message}`);
      }
    }
  }
}
