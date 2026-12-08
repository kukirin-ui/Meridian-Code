/* OpenAI-compatible completion envelope guard: shape checks only, never semantic validation. */
(function (W) {
  'use strict';
  if (W.MeridianOpenAIContract) return;
  var R = W.MeridianSchemaRuntime;
  if (!R) { W.MeridianOpenAIContract = { available: false, validate: function () { return { ok: false, errors: ['schema runtime unavailable'] }; } }; return; }
  var call = { type: 'object', required: ['function'], properties: {
    id: { type: 'string', maxLength: 256 }, type: { const: 'function' },
    function: { type: 'object', required: ['name', 'arguments'], properties: { name: { type: 'string', minLength: 1, maxLength: 128 }, arguments: { type: ['string', 'object'], maxLength: 2097152 } } }
  }};
  var message = { type: 'object', properties: {
    role: { type: 'string', enum: ['assistant', 'system', 'user', 'tool'] },
    content: { type: ['string', 'null'], maxLength: 2097152 },
    tool_calls: { type: 'array', maxItems: 64, items: call },
    reasoning_content: { type: ['string', 'null'], maxLength: 2097152 }
  }};
  var schema = { type: 'object', required: ['choices'], properties: {
    id: { type: 'string', maxLength: 256 },
    choices: { type: 'array', minItems: 1, maxItems: 64, items: { type: 'object', required: ['message'], properties: {
      index: { type: 'integer', minimum: 0 }, message: message, finish_reason: { type: ['string', 'null'], maxLength: 128 }
    }}},
    usage: { type: 'object', properties: { prompt_tokens: { type: 'integer', minimum: 0 }, completion_tokens: { type: 'integer', minimum: 0 }, total_tokens: { type: 'integer', minimum: 0 } } }
  }};
  R.register('openai.chat.completion.v1', { type: 'object' }, schema);
  W.MeridianOpenAIContract = { available: true, schema: schema, validate: function (value) { return R.validateOutput('openai.chat.completion.v1', value); } };
})(window);
