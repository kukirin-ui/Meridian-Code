#!/usr/bin/env node
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
'use strict';
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const window = {};
vm.runInNewContext(fs.readFileSync(__K.web("meridian-schema-runtime.js"), 'utf8'), { window });
vm.runInNewContext(fs.readFileSync(__K.web("meridian-tools.js"), 'utf8'), { window });
const T = window.MeridianTools;
let checks = 0;
function check(ok, name) { assert.ok(ok, name); checks++; }
const valid = [
  { name: 'run_command', arguments: JSON.stringify({ command: 'echo hello' }) },
  { name: 'write_file', arguments: JSON.stringify({ path: 'a.py', content: 'print(1)' }) },
  { name: 'build_program', arguments: JSON.stringify({ language: 'python', description: 'make a CLI' }) }
];
valid.forEach(c => check(T.validate(c).ok, 'accept valid ' + c.name));
check(T.toBlocks(valid).split('```').length === 7, 'all valid calls become blocks');
const invalid = [
  { name: 'run_command', arguments: '{"command":"echo","extra":true}' },
  { name: 'run_command', arguments: '{"command":2}' },
  { name: 'run_command', arguments: '{}' },
  { name: 'write_file', arguments: '{"path":"x","content":null}' },
  { name: 'build_program', arguments: '{"language":"brainfuck","description":"x"}' },
  { name: 'unknown_tool', arguments: '{}' },
  { name: 'run_command', arguments: '{broken json' },
  { name: 'write_file', arguments: '{"path":"x y","content":"z"}' }
];
invalid.forEach(c => check(!T.validate(c).ok, 'reject invalid ' + c.name + ' args ' + c.arguments));
check(T.toBlocks(invalid).length === 0, 'invalid calls are never converted into executable blocks');
check(T.validate({ name: 'run_command', arguments: { command: 'x' } }).ok, 'accept object args');
check(window.MeridianSchemaRuntime.contractNames().length === T.names.length && T.names.length === 14, 'contracts registered for every tool');
check(window.MeridianSchemaRuntime.validateOutput('tool.run_command.v1', '```termux\necho ok\n```').ok, 'tool block output passes contract');
check(!window.MeridianSchemaRuntime.validateOutput('tool.run_command.v1', { block: true }).ok, 'tool output rejects non-string payload');
check(!window.MeridianSchemaRuntime.validateOutput('tool.run_command.v1', 'x'.repeat(2097153)).ok, 'tool output rejects oversized payload');
console.log('tool-schema-validation PASS: ' + checks + ' checks');
