const test = require('node:test');
const assert = require('node:assert');
const m = require('./age.js');

test('18 is adult', () => assert.strictEqual(m.isAdult(18), true));
test('17 is not', () => assert.strictEqual(m.isAdult(17), false));
