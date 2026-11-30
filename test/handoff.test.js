'use strict';
const assert = require('assert');
const { Handoff } = require('../src/handoff');

const h = new Handoff();

const a = h.open();
assert.strictEqual(h.state(a), 'open');
h.resolve(a, 'taken');
assert.strictEqual(h.state(a), 'taken');
h.resolve(a, 'dismissed');   // the window closes right after Start download
assert.strictEqual(h.state(a), 'taken', 'the first answer stays');
console.log('ok  Start download is "taken" even though the window closes afterwards');

const b = h.open();
h.resolve(b, 'dismissed');
assert.strictEqual(h.state(b), 'dismissed');
assert.notStrictEqual(a, b);
console.log('ok  closing the window without choosing is "dismissed"');

assert.strictEqual(h.state('not-a-ticket'), 'unknown');
h.resolve('not-a-ticket', 'taken');
assert.strictEqual(h.state('not-a-ticket'), 'unknown');
console.log('ok  an unknown ticket (the app was restarted) says unknown');

const old = h.open(1000);
h.open(1000 + 61 * 60 * 1000);
assert.strictEqual(h.state(old), 'unknown', 'old tickets are dropped');
console.log('ok  old tickets are dropped');
console.log('all passed');
