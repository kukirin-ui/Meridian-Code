/* Shared, fail-closed JSON Schema subset for Meridian capability boundaries. */
(function (W) {
  'use strict';
  if (W.MeridianSchemaRuntime) return;
  var contracts = Object.create(null);
  function kind(v) { if (v === null) return 'null'; if (Array.isArray(v)) return 'array'; if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number'; if (typeof v === 'object') return 'object'; return typeof v; }
  function equal(a, b, depth) { depth = depth || 0; if ( depth > 64) return false; if (a === b) return true; if (a === null || b === null || typeof a !== typeof b) return false; if (typeof a !== 'object') return false; if (Array.isArray(a) !== Array.isArray(b)) return false; var ak = Object.keys(a), bk = Object.keys(b); if (ak.length !== bk.length) return false; for (var i = 0; i < ak.length; i++) { var k = ak[i]; if (!Object.prototype.hasOwnProperty.call(b, k) || !equal(a[k], b[k], depth + 1)) return false; } return true; }
  function walk(s, v, p, e) {
    p = p || '$'; e = e || [];
    if (!s || typeof s !== 'object' || Array.isArray(s)) { e.push(p + ': invalid schema'); return e; }
    var supported = ['$schema','title','description','default','examples','deprecated','type','const','enum','oneOf','anyOf','allOf','not','properties','required','additionalProperties','items','minItems','maxItems','uniqueItems','minLength','maxLength','pattern','format','minimum','maximum','exclusiveMinimum','exclusiveMaximum','multipleOf','minProperties','maxProperties'];
    Object.keys(s).forEach(function (k) { if (supported.indexOf(k) < 0) e.push(p + ': unsupported schema keyword ' + k); });
    if (Object.prototype.hasOwnProperty.call(s, 'const') && !equal(v, s.const)) e.push(p + ': const mismatch');
    if (s.enum && !s.enum.some(function (x) { return equal(x, v); })) e.push(p + ': enum mismatch');
    if (s.oneOf) { var n = s.oneOf.filter(function (x) { return walk(x, v, p, []).length === 0; }).length; if (n !== 1) e.push(p + ': oneOf expected exactly one match'); }
    if (s.anyOf && !s.anyOf.some(function (x) { return walk(x, v, p, []).length === 0; })) e.push(p + ': anyOf no match');
    if (s.allOf) s.allOf.forEach(function (x) { walk(x, v, p, e); });
    if (s.not && walk(s.not, v, p, []).length === 0) e.push(p + ': not schema matched');
    if (s.type) { var ts = Array.isArray(s.type) ? s.type : [s.type], actual = kind(v), matches = ts.indexOf(actual) >= 0 || (actual === 'integer' && ts.indexOf('number') >= 0); if (!matches) { e.push(p + ': expected ' + ts.join('|')); return e; } }
    if (kind(v) === 'object') {
      var props = s.properties || {};
      (s.required || []).forEach(function (k) { if (!Object.prototype.hasOwnProperty.call(v, k)) e.push(p + ': missing required ' + k); });
      Object.keys(v).forEach(function (k) { if (Object.prototype.hasOwnProperty.call(props, k)) walk(props[k], v[k], p + '.' + k, e); else if (s.additionalProperties === false) e.push(p + '.' + k + ': unexpected property'); else if (s.additionalProperties && typeof s.additionalProperties === 'object') walk(s.additionalProperties, v[k], p + '.' + k, e); });
      if (s.minProperties != null && Object.keys(v).length < s.minProperties) e.push(p + ': too few properties'); if (s.maxProperties != null && Object.keys(v).length > s.maxProperties) e.push(p + ': too many properties');
    } else if (kind(v) === 'array') {
      if (s.minItems != null && v.length < s.minItems) e.push(p + ': too few items'); if (s.maxItems != null && v.length > s.maxItems) e.push(p + ': too many items');
      if (s.uniqueItems) { for (var i = 0; i < v.length; i++) for (var j = 0; j < i; j++) if (equal(v[i], v[j])) { e.push(p + ': duplicate array item'); i = v.length; break; } }
      if (s.items) v.forEach(function (x, i) { walk(s.items, x, p + '[' + i + ']', e); });
    } else if (typeof v === 'string') {
      if (s.minLength != null && v.length < s.minLength) e.push(p + ': too short'); if (s.maxLength != null && v.length > s.maxLength) e.push(p + ': too long');
      if (s.pattern) { try { if (!(new RegExp(s.pattern)).test(v)) e.push(p + ': pattern mismatch'); } catch (_) { e.push(p + ': invalid schema pattern'); } }
      if (s.format === 'email' && !/^\S+@\S+\.\S+$/.test(v)) e.push(p + ': invalid email'); if (s.format === 'uri' && !/^https?:\/\//i.test(v)) e.push(p + ': invalid uri'); if (s.format === 'date-time' && !Number.isFinite(Date.parse(v))) e.push(p + ': invalid date-time');
    } else if (typeof v === 'number') {
      if (!Number.isFinite(v)) e.push(p + ': non-finite number');
      if (s.minimum != null && v < s.minimum) e.push(p + ': below minimum'); if (s.maximum != null && v > s.maximum) e.push(p + ': above maximum'); if (s.exclusiveMinimum != null && v <= s.exclusiveMinimum) e.push(p + ': below exclusive minimum'); if (s.exclusiveMaximum != null && v >= s.exclusiveMaximum) e.push(p + ': above exclusive maximum'); if (s.multipleOf != null && s.multipleOf > 0 && Math.abs(v / s.multipleOf - Math.round(v / s.multipleOf)) > 1e-9) e.push(p + ': not multipleOf');
    }
    return e;
  }
  function validate(schema, value) { var errors = walk(schema, value, '$', []); return { ok: errors.length === 0, errors: errors }; }
  function register(name, input, output) { name = String(name || '').trim(); if (!name || name.length > 128 || !input || !output || contracts[name]) return false; contracts[name] = { input: input, output: output }; return true; }
  function contractCheck(name, direction, value) { var c = contracts[String(name || '')]; if (!c) return { ok: false, errors: ['unknown contract: ' + name] }; return validate(c[direction], value); }
  W.MeridianSchemaRuntime = { validate: validate, typeOf: kind, register: register, validateInput: function (name, value) { return contractCheck(name, 'input', value); }, validateOutput: function (name, value) { return contractCheck(name, 'output', value); }, contractNames: function () { return Object.keys(contracts).sort(); } };
})(window);
