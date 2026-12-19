const test = require('node:test');
const assert = require('node:assert');
const m = require('./range.js');

test('backwards is empty', () => assert.deepStrictEqual(m.range(2, 1), []));
