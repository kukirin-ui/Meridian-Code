const test = require('node:test');
const assert = require('node:assert');
const m = require('./max.js');

test('max', () => assert.strictEqual(m.max([3, 9, 2]), 9));
test('empty', () => assert.strictEqual(m.max([]), null));
