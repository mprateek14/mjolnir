'use strict';
// When the browser starts a download and the extension passes it to the app, the browser's own download waits.
// The app opens its file-info window, and the extension asks here what the user did with it:
//   open       the window is still on screen
//   taken      the user pressed Start download or Download later, so the app has it
//   dismissed  the window was cancelled or closed, so the browser should carry on
//   unknown    this app does not know the ticket (it was restarted), so the browser should carry on
const crypto = require('crypto');

const KEEP_MS = 60 * 60 * 1000;

class Handoff {
  constructor() { this.tickets = new Map(); }

  open(now = Date.now()) {
    for (const [id, t] of this.tickets) if (now - t.at > KEEP_MS) this.tickets.delete(id);
    const id = crypto.randomUUID();
    this.tickets.set(id, { state: 'open', at: now });
    return id;
  }

  // The first answer stays: a window that was submitted and then closed is "taken", not "dismissed".
  resolve(id, state) {
    const t = this.tickets.get(id);
    if (t && t.state === 'open') t.state = state;
  }

  state(id) {
    const t = this.tickets.get(id);
    return t ? t.state : 'unknown';
  }
}

module.exports = { Handoff };
