const test = require('node:test');
const assert = require('node:assert');
const m = require('./cart.js');

test('no tax in the US', () => assert.strictEqual(m.total(10, 'US'), 10));
