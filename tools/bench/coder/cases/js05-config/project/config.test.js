const test = require('node:test');
const assert = require('node:assert');
const m = require('./config.js');

test('good', () => assert.deepStrictEqual(m.parseConfig('{"a":1}'), { a: 1 }));
test('broken', () => assert.deepStrictEqual(m.parseConfig('{oops'), {}));
