const test = require('node:test');
const assert = require('node:assert');
const m = require('./duration.js');

test('65', () => assert.strictEqual(m.duration(65), '1:05'));
test('600', () => assert.strictEqual(m.duration(600), '10:00'));
