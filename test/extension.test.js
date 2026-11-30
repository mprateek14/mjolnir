'use strict';
// Runs extension/background.js against a fake browser and a fake app, to check what happens to a browser download.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '../extension/background.js'), 'utf8');
const MB = 1024 * 1024;

// `answers` is what the app says to "what did the user do?", one answer per question. `app` can be 'down' (not running).
function run({ item, answers = ['open', 'taken'], app = 'up', browser = [{ state: 'in_progress' }] }) {
  const calls = { add: 0, ask: 0, pause: [], resume: [], cancel: [], erase: [] };
  let onCreated = null;
  const noop = { addListener() {}, removeAll(cb) { cb && cb(); }, create() {} };
  const chrome = {
    runtime: { onInstalled: noop, onMessage: noop, lastError: null },
    contextMenus: { ...noop, onClicked: noop },
    action: { setBadgeText() {}, setBadgeBackgroundColor() {}, setTitle() {} },
    webRequest: { onBeforeRequest: noop },
    tabs: { onUpdated: noop, onRemoved: noop },
    cookies: { getAll: async () => [] },
    downloads: {
      onCreated: { addListener(fn) { onCreated = fn; } },
      search: async () => { const b = browser.length > 1 ? browser.shift() : browser[0]; return b ? [{ id: 7, ...b }] : []; },
      pause(id, cb) { calls.pause.push(id); cb && cb(); },
      resume(id, cb) { calls.resume.push(id); cb && cb(); },
      cancel(id, cb) { calls.cancel.push(id); cb && cb(); },
      erase(q) { calls.erase.push(q.id); },
    },
  };
  const fetch = async (url, opt) => {
    if (app === 'down') throw new Error('connection refused');
    const json = (o) => ({ ok: true, status: 200, json: async () => o });
    if (url.endsWith('/config')) return json({ enabled: true, minBytes: 2 * MB });
    if (url.endsWith('/add')) { calls.add++; return json({ ticket: 't1' }); }
    if (url.endsWith('/result')) { calls.ask++; return json({ state: answers.length > 1 ? answers.shift() : answers[0] }); }
    throw new Error('unexpected ' + url);
  };
  const ctx = vm.createContext({ chrome, fetch, navigator: { userAgent: 'test' }, console, setTimeout: (fn) => setImmediate(fn), URL });
  vm.runInContext(code, ctx);
  const item0 = { id: 7, state: 'in_progress', url: 'https://site/f.bin', finalUrl: 'https://site/f.bin', referrer: '', totalBytes: 0, ...item };
  return { calls, start: async () => { await onCreated(item0); } };
}

(async () => {
  // under the limit: the browser keeps it and the app is never asked
  let t = run({ item: { totalBytes: 300 * 1024 } });
  await t.start();
  assert.strictEqual(t.calls.add, 0);
  assert.deepStrictEqual(t.calls.pause, []);
  console.log('ok  a file the browser says is small is left alone');

  // Start download in the app: the browser copy is cancelled and removed
  t = run({ item: { totalBytes: 40 * MB }, answers: ['open', 'open', 'taken'] });
  await t.start();
  assert.strictEqual(t.calls.add, 1);
  assert.deepStrictEqual(t.calls.pause, [7], 'the browser waits while the window is open');
  assert.strictEqual(t.calls.ask, 3, 'it keeps asking while the window is open');
  assert.deepStrictEqual(t.calls.cancel, [7]);
  assert.deepStrictEqual(t.calls.erase, [7]);
  assert.deepStrictEqual(t.calls.resume, []);
  console.log('ok  Start download: the app has it and the browser copy is removed');

  // the window was cancelled or closed: the browser carries on, nothing is lost
  t = run({ item: { totalBytes: 40 * MB }, answers: ['open', 'dismissed'] });
  await t.start();
  assert.deepStrictEqual(t.calls.pause, [7]);
  assert.deepStrictEqual(t.calls.resume, [7]);
  assert.deepStrictEqual(t.calls.cancel, []);
  console.log('ok  closing the window: the browser download resumes');

  // a download with no size at all (a PDF, a stream) follows the same single path
  t = run({ item: { totalBytes: 0 }, answers: ['dismissed'] });
  await t.start();
  assert.strictEqual(t.calls.add, 1, 'no size is not a reason to skip the app');
  assert.deepStrictEqual(t.calls.resume, [7]);
  console.log('ok  a download of unknown size is offered to the app, and closing the window gives it back');

  // the app was restarted and forgot the ticket, or went away while we waited
  t = run({ item: { totalBytes: 40 * MB }, answers: ['unknown'] });
  await t.start();
  assert.deepStrictEqual(t.calls.resume, [7]);
  assert.deepStrictEqual(t.calls.cancel, []);
  console.log('ok  if the app lost track, the browser carries on');

  // the app is not running at all: the browser is never touched
  t = run({ item: { totalBytes: 40 * MB }, app: 'down' });
  await t.start();
  assert.deepStrictEqual(t.calls.pause, []);
  assert.deepStrictEqual(t.calls.cancel, []);
  console.log('ok  with the app closed, the browser downloads as usual');

  // the user cancelled it in the browser, or it already finished: nothing to decide
  for (const browser of [[{ state: 'complete' }], [{ state: 'interrupted' }], []]) {
    t = run({ item: { totalBytes: 40 * MB }, browser, answers: ['taken'] });
    await t.start();
    assert.deepStrictEqual(t.calls.cancel, []);
    assert.deepStrictEqual(t.calls.resume, []);
  }
  console.log('ok  a download that finished or was cancelled in the browser is left alone');
  console.log('all passed');
})().catch((e) => { console.error(e); process.exit(1); });
