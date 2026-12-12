/* MERIDIAN_TOOLS  meridian-tools.js: the family's tools for models, one list (3.0.00, pinned per app).

   Meridian's own actions, as OpenAI-style tools (the form llama-server takes with --jinja, the same form Chat's Model Lab
   tests): every model that can call tools gets the same list, in the same order (a fixed order keeps llama-server's prompt
   cache warm). A tool call is not run here: it becomes the block a model would otherwise write (```termux, ```file,
   ```build), so it runs through the one path that already exists, with its holds and checks, through Core:
     run_command    -> ```termux       Chat's Me mode / Run (destructive commands wait for the owner's tap)
     write_file     -> ```file <path>  checked in the sandbox, the old file backed up first
     build_program  -> ```build <lang> Parallel writes, tests and delivers it (Core opens Parallel: MeridianBus.work)
   Which models get the list is measured, not assumed: Chat's Model Lab tool test (right tool with exact arguments).

   MeridianTools.list()            the tools, OpenAI form
   MeridianTools.toBlocks(calls)   tool_calls from an answer -> the blocks, as text ("" when none is one of these)
   MeridianTools.names             the tool names */
(function (W) {
  "use strict";
  if (W.MeridianTools) return;
  var LANGS = ["python", "bash", "javascript", "typescript", "c", "cpp", "go", "rust", "lua", "ruby", "web"];   /* web: a web app with a real screen */
  function fn(name, desc, props, req) { return { type: "function", function: { name: name, description: desc, parameters: { type: "object", properties: props, required: req, additionalProperties: false } } }; }
  function validate(schema, value) {
    if (!W.MeridianSchemaRuntime) return { ok: false, errors: ["schema runtime unavailable"] };
    return W.MeridianSchemaRuntime.validate(schema, value);
  }
  function schemaFor(name) { for (var i = 0; i < LIST.length; i++) if (LIST[i].function.name === name) return LIST[i].function.parameters; return null; }
  function ensureContracts() {
    if (!W.MeridianSchemaRuntime) return false;
    LIST.forEach(function (t) {
      var name = t.function.name;
      if (W.MeridianSchemaRuntime.contractNames().indexOf("tool." + name + ".v1") < 0)
        W.MeridianSchemaRuntime.register("tool." + name + ".v1", t.function.parameters, { type: "string", maxLength: 2097152 });
    });
    return true;
  }
  function outputValid(name, block) { ensureContracts(); return W.MeridianSchemaRuntime ? W.MeridianSchemaRuntime.validateOutput("tool." + name + ".v1", block).ok : false; }
  function validateCall(call) {
    var c = call && (call.function || call), a = args(c);
    if (!c || typeof c.name !== "string") return { ok: false, errors: ["missing function name"] };
    var schema = schemaFor(c.name); if (!schema) return { ok: false, errors: ["unknown tool: " + c.name] };
    if (!a) return { ok: false, errors: ["arguments are not valid JSON object"] };
    if (ensureContracts()) return W.MeridianSchemaRuntime.validateInput("tool." + c.name + ".v1", a);
    return validate(schema, a);
  }
  var LIST = [
    fn("run_command", "Run a shell command on the phone in Termux, as the owner. Its output comes back in the next message. Deleting, flashing, rebooting or pushing waits for the owner's tap.",
      { command: { type: "string", minLength: 1, maxLength: 16384, description: "the command, as typed in Termux" } }, ["command"]),
    fn("write_file", "Create or replace a file with its whole content. It is checked first with that language's own tool when the phone has it (Python, JavaScript, JSON, shell, C, C++, Java, Go, Rust, Ruby, Lua, PHP, TypeScript, Kotlin); if the tool is not installed the file is still written and the reply says so. The old file is backed up, and a failed check comes back to fix.",
      { path: { type: "string", minLength: 1, maxLength: 512, pattern: "^[^\\s]+$", description: "the file's path, ~/ for Termux's home" }, content: { type: "string", maxLength: 2097152, description: "the whole file, at most 2 MiB" } }, ["path", "content"]),
    fn("build_program", "Have a whole program written, tested and delivered: Parallel writes it with its tests, runs them in its Sandbox, repairs what fails, saves the working program in Termux and sends the result back.",
      { language: { type: "string", enum: LANGS }, description: { type: "string", minLength: 1, maxLength: 8000, description: "what the program must do" } }, ["language", "description"])
  ];
  function args(c) {
    var a = c && c.arguments;
    if (typeof a === "string") { try { a = JSON.parse(a || "{}"); } catch (e) { a = null; } }
    return a && typeof a === "object" ? a : null;
  }
  /* a fence cannot hold its own closing backticks; such content is refused rather than broken */
  function clean(s) { s = String(s == null ? "" : s); return /```/.test(s) ? null : s.replace(/\s+$/, ""); }
  function toBlocks(calls) {
    var out = [];
    (Array.isArray(calls) ? calls : []).forEach(function (t) {
      var c = t && (t.function || t), a = args(c), verdict = validateCall(t); if (!c || !a || !verdict.ok) return;
      if (c.name === "run_command") { var cmd = clean(a.command); if (cmd && cmd.trim()) { var block = "```termux\n" + cmd.trim() + "\n```"; if (outputValid(c.name, block)) out.push(block); } }
      else if (c.name === "write_file") { var p = String(a.path || "").trim(), body = clean(a.content); if (p && !/\s/.test(p) && body != null) { var block = "```file " + p + "\n" + body + "\n```"; if (outputValid(c.name, block)) out.push(block); } }
      else if (c.name === "build_program") { var l = String(a.language || "").toLowerCase(), d = clean(a.description); if (LANGS.indexOf(l) >= 0 && d && d.trim()) { var block = "```build " + l + "\n" + d.trim() + "\n```"; if (outputValid(c.name, block)) out.push(block); } }
    });
    return out.join("\n\n");
  }
  ensureContracts();
  W.MeridianTools = { list: function () { return JSON.parse(JSON.stringify(LIST)); }, toBlocks: toBlocks, validate: validateCall, names: LIST.map(function (t) { return t.function.name; }) };
})(window);
