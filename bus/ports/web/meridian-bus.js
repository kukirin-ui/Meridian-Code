/* MERIDIAN_BUS  meridian-bus.js: the family's port bus (F Prime pattern), in every app (inlined, pinned per app).

   Apps never talk to each other directly. A port is a named, typed channel kept in Meridian Core's data provider
   (content://com.meridian.core.data, namespace "port.<name>"), declared once in bus/ports/conf/ports.json:
     tlm  live reading      MeridianBus.publish (owner only)      MeridianBus.subscribe / read (anyone)
     prm  setting           MeridianBus.publish (owner only)      MeridianBus.subscribe / read (anyone)
     cmd  request to an app MeridianBus.send (any family app)     MeridianBus.inbox / take (that app)
     evr  event log         MeridianBus.log (any family app)      MeridianBus.inbox("evr.log")
   Core enforces the rules (PortRules.java): the port is declared, the calling app may write it (Android tells Core which
   app is calling), the value matches the port's schema, and Core numbers every write (seq only grows). This file checks
   the same before it asks, so a mistake shows at once in the app that made it. Stored form: {seq, at, from, data}.
   A keyed port (topology "keyed") holds one entry per key, e.g. tlm.work.chat per job id: read(name, key); its
   subscribers are called with no value on every change and read the entries they wait for.
   Change notices come from Core over ContentObserver as window.__meridianData("port.<name>"); this file is the one
   dispatcher, and an app's own window.__meridianData handler still gets every notice. */
(function () {
  "use strict";
  if (window.MeridianBus) return;
  var W = window;
  /*PORTS-BEGIN (tools/gen/genports.py, do not edit)*/
  var TOPOLOGY = {"apps":{"chat":"com.meridian.chat","core":"com.meridian.core","gaming":"com.meridian.shell.gaming","nullcloud":"com.meridian.nullcloud","parallel":"com.meridian.parallel"},"asks":{"aurora.tool":"parallel","aurora.tools":"parallel","build.look":"parallel","build.program":"parallel","build.project":"parallel","knowledge.find":"core","knowledge.google":"core","knowledge.keep":"core","knowledge.outcome":"core","lab.case":"parallel","media.make":"parallel","repair.diagnose":"parallel","repair.fix":"parallel","run.code":"parallel"},"models":{"jobs":{"agent":{"kind":"chain","ports":[8080,8081],"what":"Parallel's Coder, Work on a project: the model that plans and edits. The main model (the MoE) first, else Seat 2"},"aurora":{"kind":"chain","ports":[8080,8081,8082,8083],"what":"Aurora's open questions: 8080 first, else 8081, else 8082, else 8083 when that server is up"},"chat":{"kind":"chain","ports":[8080,8081],"what":"Chat's answers, Model Lab: Seat 1, else Seat 2 (the backup)"},"classify":{"kind":"seat","ports":[8081],"what":"Chat's classifier (advisory, 2.5 s)"},"embed":{"kind":"seat","ports":[8084],"what":"text to vectors for search by meaning (Core's knowledge, the Fixer, Android Lab)"},"fix":{"kind":"chain","ports":[8081,8080],"what":"the Fixer's line 1, Code on request, the Forge's build: Seat 2 (the worker, with its adapters), else Seat 1"},"format":{"kind":"seat","ports":[8082],"what":"Chat's formatter (only when a format is asked for): the CPU build's port"},"helper":{"kind":"chain","ports":[8080,8081],"what":"the Fixer's line 2, Recipes' undo: the main model (the MoE) looks at the problem anew after line 1's small patches failed, else Seat 2"},"judge":{"kind":"seat","ports":[8082],"what":"the Fixer's line 3, the Forge's plan review, Recipes' review: the CPU build's port"},"media":{"kind":"chain","ports":[8080,8081,8082,8083,8087],"what":"the media engine: one answer for a picture, a video, a sound, a graphic or a 3D view. Core picks the first chat model that is up"},"read":{"kind":"chain","ports":[8080,8081,8082,8083,8087],"what":"NullCloud: answers, summaries and card drafts from pages"},"rerank":{"kind":"seat","ports":[8085],"what":"orders what search by meaning found"},"research":{"kind":"chain","ports":[8080,8081],"what":"research: the two main ports, 8080 first"},"write":{"kind":"chain","ports":[8080,8081,8082,8083,8087],"what":"NullCloud: blog, book and other long writing"}},"processes":{"agent":{"exclusive":false,"steps":[{"name":"Gather","tool":"search"},{"job":"agent","name":"Plan and edit"},{"name":"Check","tool":"sandbox"},{"job":"judge","name":"Review"}],"what":"The Coder on a project: the system gathers (files, map, cards, the check), the model plans and edits one tool call at a time, every change is checked, then a second model reviews the diff"},"aurora":{"exclusive":false,"steps":[{"job":"aurora","name":"Ask"}],"what":"Aurora's open questions"},"chat":{"exclusive":false,"steps":[{"job":"chat","name":"Answer"}],"what":"Chat's answers: Seat 1, Seat 2 when Seat 1 is down"},"coder":{"exclusive":false,"steps":[{"job":"chat","name":"Plan"},{"job":"fix","name":"Code"},{"name":"Sandbox","tool":"sandbox"},{"job":"judge","name":"Review"}],"what":"Code on request and the Forge: a plan, the code, a review"},"diagnose":{"exclusive":false,"steps":[{"name":"Debugger","tool":"debugger"},{"name":"Search","tool":"search"},{"job":"fix","name":"Line 1"},{"name":"Sandbox","tool":"sandbox"},{"job":"helper","name":"Line 2"},{"job":"judge","name":"Line 3"}],"what":"Parallel's Diagnose: the debugger's view and the cards found, then the fix ladder; each line runs only when the Sandbox failed the one before"},"lab":{"exclusive":true,"steps":[{"job":"chat","name":"Measure"}],"what":"Model Lab: one model measured alone; the other on-demand ports sleep while it runs"},"media":{"exclusive":false,"steps":[{"name":"Tree","tool":"search"},{"job":"media","name":"Answer"}],"what":"The media engine: the knowledge tree, then one model job, then the stage draws what it knows"},"nullcloud":{"exclusive":false,"steps":[{"job":"read","name":"Read"},{"job":"write","name":"Write"}],"what":"NullCloud: reading pages and long writing, the first free model in order"}},"servers":{"8080":{"idle":0,"keep":"demand","name":"main","owner":"chat","role":"chat","what":"Main model, seat 1: Chat's answers first, the Fixer's line 2 (it looks at what line 1's small patches could not fix), long writing and research; with 8081 it carries Android Lab"},"8081":{"idle":10,"keep":"demand","name":"helper","owner":"chat","role":"chat","what":"Main model, seat 2: the Fixer's first line and its adapters; with 8080 it carries Android Lab and research, and answers Chat when 8080 is down or busy"},"8082":{"idle":3,"keep":"demand","name":"cpu","owner":"chat","role":"chat","what":"The CPU build's port: a small model on the CPU (format, judge)"},"8083":{"idle":3,"keep":"demand","name":"gpu","owner":"chat","role":"chat","what":"The GPU build's port: a small model on the GPU"},"8084":{"idle":0,"keep":"always","name":"embedding","owner":"core","role":"embedding","what":"The embedded model (text to vectors) that works in Core: search by meaning for Core's knowledge, the Fixer and Android Lab"},"8085":{"idle":10,"keep":"demand","name":"reranker","owner":"core","role":"rerank","what":"The reranker: orders the cards the embedded model found; woken by the first search, sleeps after its idle minutes"},"8086":{"idle":0,"keep":"always","name":"search","owner":"core","role":"search","what":"The search index server: vectors first, then the reranker"},"8087":{"idle":3,"keep":"demand","name":"litert","owner":"core","role":"chat","what":"LiteRT-LM: a small .litertlm model on the NPU, GPU or CPU, whichever loads it first"}}},"ports":{"cap.now":{"keyed":false,"maxBytes":65536,"owner":"core","schema":{"properties":{"level":{"enum":["none","shell","root"],"type":"string"},"root":{"type":"boolean"},"shell":{"type":"boolean"},"termux":{"type":"boolean"},"wake":{"type":"boolean"}},"required":["level","shell","root"],"type":"object"},"type":"tlm"},"cmd.ask.chat":{"keyed":false,"maxBytes":600000,"owner":"chat","schema":{"properties":{"body":{"maxLength":200000,"type":"string"},"id":{"maxLength":80,"type":"string"},"kind":{"enum":["ask","ask-stop","ask-answer"],"type":"string"}},"required":["kind","id"],"type":"object"},"type":"cmd"},"cmd.ask.core":{"keyed":false,"maxBytes":600000,"owner":"core","schema":{"properties":{"body":{"maxLength":200000,"type":"string"},"id":{"maxLength":80,"type":"string"},"kind":{"enum":["ask","ask-stop","ask-answer"],"type":"string"}},"required":["kind","id"],"type":"object"},"type":"cmd"},"cmd.ask.gaming":{"keyed":false,"maxBytes":600000,"owner":"gaming","schema":{"properties":{"body":{"maxLength":200000,"type":"string"},"id":{"maxLength":80,"type":"string"},"kind":{"enum":["ask","ask-stop","ask-answer"],"type":"string"}},"required":["kind","id"],"type":"object"},"type":"cmd"},"cmd.ask.nullcloud":{"keyed":false,"maxBytes":600000,"owner":"nullcloud","schema":{"properties":{"body":{"maxLength":200000,"type":"string"},"id":{"maxLength":80,"type":"string"},"kind":{"enum":["ask","ask-stop","ask-answer"],"type":"string"}},"required":["kind","id"],"type":"object"},"type":"cmd"},"cmd.ask.parallel":{"keyed":false,"maxBytes":600000,"owner":"parallel","schema":{"properties":{"body":{"maxLength":200000,"type":"string"},"id":{"maxLength":80,"type":"string"},"kind":{"enum":["ask","ask-stop","ask-answer"],"type":"string"}},"required":["kind","id"],"type":"object"},"type":"cmd"},"cmd.chat":{"keyed":false,"maxBytes":65536,"owner":"chat","schema":{"properties":{"arg":{"maxLength":2000,"type":"string"},"check":{"maxLength":40,"type":"string"},"from":{"maxLength":16,"type":"string"},"id":{"maxLength":40,"type":"string"},"kind":{"maxLength":32,"type":"string"},"release":{"type":"boolean"},"ts":{"type":"number"},"wake":{"type":"boolean"}},"required":["kind"],"type":"object"},"type":"cmd"},"cmd.core":{"keyed":false,"maxBytes":65536,"owner":"core","schema":{"properties":{"arg":{"maxLength":2000,"type":"string"},"check":{"maxLength":40,"type":"string"},"from":{"maxLength":16,"type":"string"},"id":{"maxLength":40,"type":"string"},"kind":{"maxLength":32,"type":"string"},"release":{"type":"boolean"},"ts":{"type":"number"},"wake":{"type":"boolean"}},"required":["kind"],"type":"object"},"type":"cmd"},"cmd.gaming":{"keyed":false,"maxBytes":65536,"owner":"gaming","schema":{"properties":{"arg":{"maxLength":2000,"type":"string"},"check":{"maxLength":40,"type":"string"},"from":{"maxLength":16,"type":"string"},"id":{"maxLength":40,"type":"string"},"kind":{"maxLength":32,"type":"string"},"release":{"type":"boolean"},"ts":{"type":"number"},"wake":{"type":"boolean"}},"required":["kind"],"type":"object"},"type":"cmd"},"cmd.nullcloud":{"keyed":false,"maxBytes":65536,"owner":"nullcloud","schema":{"properties":{"arg":{"maxLength":2000,"type":"string"},"check":{"maxLength":40,"type":"string"},"from":{"maxLength":16,"type":"string"},"id":{"maxLength":40,"type":"string"},"kind":{"maxLength":32,"type":"string"},"release":{"type":"boolean"},"ts":{"type":"number"},"wake":{"type":"boolean"}},"required":["kind"],"type":"object"},"type":"cmd"},"cmd.parallel":{"keyed":false,"maxBytes":65536,"owner":"parallel","schema":{"properties":{"arg":{"maxLength":2000,"type":"string"},"check":{"maxLength":40,"type":"string"},"from":{"maxLength":16,"type":"string"},"id":{"maxLength":40,"type":"string"},"kind":{"maxLength":32,"type":"string"},"release":{"type":"boolean"},"ts":{"type":"number"},"wake":{"type":"boolean"}},"required":["kind"],"type":"object"},"type":"cmd"},"evr.adapter":{"keyed":false,"maxBytes":65536,"owner":"*","schema":{"properties":{"at":{"type":"number"},"err":{"maxLength":200,"type":"string"},"job":{"maxLength":40,"type":"string"},"kind":{"enum":["used","missing","pass","fail"],"type":"string"},"slot":{"maxLength":32,"type":"string"}},"required":["slot","kind"],"type":"object"},"type":"evr"},"evr.beat":{"keyed":false,"maxBytes":4096,"owner":"*","schema":{"properties":{"at":{"type":"number"},"err":{"maxLength":240,"type":"string"},"errAt":{"type":"number"},"id":{"maxLength":48,"type":"string"},"ms":{"minimum":0,"type":"number"},"note":{"maxLength":160,"type":"string"},"off":{"type":"boolean"},"ok":{"type":"boolean"}},"required":["id","at","ok"],"type":"object"},"type":"evr"},"evr.log":{"keyed":false,"maxBytes":65536,"owner":"*","schema":{"properties":{"level":{"enum":["info","warn","error"],"type":"string"},"what":{"maxLength":200,"type":"string"}},"required":["what"],"type":"object"},"type":"evr"},"evr.outcome":{"keyed":false,"maxBytes":65536,"owner":"*","schema":{"properties":{"action":{"maxLength":120,"type":"string"},"card":{"maxLength":64,"type":"string"},"ctx":{"maxLength":64,"type":"string"},"evidence":{"maxLength":200,"type":"string"},"learner":{"enum":["core","chat","gaming","parallel","nullcloud"],"type":"string"},"reward":{"maximum":1,"minimum":0,"type":"number"}},"required":["learner","action","reward"],"type":"object"},"type":"evr"},"evr.qa":{"keyed":false,"maxBytes":4096,"owner":"*","schema":{"properties":{"blocked":{"type":"boolean"},"check":{"maxLength":40,"type":"string"},"id":{"maxLength":40,"type":"string"},"ms":{"minimum":0,"type":"number"},"ok":{"type":"boolean"},"said":{"maxLength":2000,"type":"string"}},"required":["id","check","ok"],"type":"object"},"type":"evr"},"prm.doctor":{"keyed":false,"maxBytes":65536,"owner":"parallel","schema":{"type":"object"},"type":"prm"},"prm.engine":{"keyed":false,"maxBytes":65536,"owner":"chat","schema":{"properties":{"at":{"type":"number"},"ctx":{"maximum":1048576,"minimum":0,"type":"integer"},"file":{"maxLength":400,"type":"string"},"helper":{"properties":{"ctx":{"maximum":1048576,"minimum":0,"type":"integer"},"name":{"maxLength":200,"type":"string"},"think":{"type":"boolean"},"up":{"type":"boolean"},"url":{"maxLength":200,"type":"string"}},"type":"object"},"judge":{"properties":{"ctx":{"maximum":1048576,"minimum":0,"type":"integer"},"name":{"maxLength":200,"type":"string"},"think":{"type":"boolean"},"up":{"type":"boolean"},"url":{"maxLength":200,"type":"string"}},"type":"object"},"mesh":{"type":"boolean"},"mmproj":{"maxLength":400,"type":"string"},"name":{"maxLength":200,"type":"string"},"reader":{"properties":{"ctx":{"maximum":1048576,"minimum":0,"type":"integer"},"name":{"maxLength":200,"type":"string"},"url":{"maxLength":200,"type":"string"}},"type":"object"},"reading":{"type":"object"},"tune":{"type":"object"},"url":{"maxLength":200,"type":"string"},"v":{"type":"integer"}},"required":["url","name"],"type":"object"},"type":"prm"},"prm.games":{"keyed":false,"maxBytes":65536,"owner":"gaming","schema":{"items":{"properties":{"pkg":{"maxLength":200,"type":"string"}},"required":["pkg"],"type":"object"},"type":"array"},"type":"prm"},"prm.platform":{"keyed":false,"maxBytes":262144,"owner":"core","schema":{"properties":{"at":{"type":"number"},"caps":{"type":"object"},"features":{"maxLength":2000,"type":"string"},"key":{"maxLength":600,"type":"string"},"level":{"enum":["app","shell"]},"props":{"type":"object"},"sections":{"type":"array"},"v":{"minimum":1,"type":"integer"}},"required":["v","at","key","level","sections","caps"],"type":"object"},"type":"prm"},"prm.premium":{"keyed":false,"maxBytes":65536,"owner":"core","schema":{"properties":{"at":{"type":"number"},"on":{"type":"boolean"}},"required":["on"],"type":"object"},"type":"prm"},"prm.suite":{"keyed":false,"maxBytes":65536,"owner":"core","schema":{"properties":{"at":{"type":"number"},"heat":{"properties":{"ap":{"maximum":95,"minimum":35,"type":"integer"},"batt":{"maximum":65,"minimum":25,"type":"integer"},"cpu":{"maximum":100,"minimum":40,"type":"integer"},"gpu":{"maximum":100,"minimum":40,"type":"integer"},"on":{"type":"boolean"}},"required":["on","batt","cpu","gpu","ap"],"type":"object"},"helpers":{"properties":{"chat":{"type":"boolean"},"core":{"type":"boolean"},"gaming":{"type":"boolean"},"nullcloud":{"type":"boolean"},"parallel":{"type":"boolean"},"translator":{"type":"boolean"}},"type":"object"},"net":{"properties":{"core":{"type":"boolean"},"hard":{"type":"boolean"},"master":{"type":"boolean"}},"type":"object"},"safe":{"properties":{"ap":{"maximum":95,"minimum":35,"type":"integer"},"batt":{"maximum":65,"minimum":25,"type":"integer"},"cpu":{"maximum":100,"minimum":40,"type":"integer"},"gpu":{"maximum":100,"minimum":40,"type":"integer"},"on":{"type":"boolean"}},"required":["on","batt","cpu","gpu","ap"],"type":"object"}},"required":["helpers","heat","safe"],"type":"object"},"type":"prm"},"prm.theme":{"keyed":false,"maxBytes":131072,"owner":"core","schema":{"properties":{"at":{"type":"number"},"name":{"maxLength":80,"type":"string"},"v":{"minimum":1,"type":"integer"}},"required":["v","name"],"type":"object"},"type":"prm"},"tlm.answers":{"keyed":false,"maxBytes":65536,"owner":"core","schema":{"properties":{"answers":{"items":{"type":"object"},"maxItems":160,"type":"array"}},"required":["answers"],"type":"object"},"type":"tlm"},"tlm.app.chat":{"keyed":false,"maxBytes":65536,"owner":"chat","schema":{"properties":{"active":{"type":"boolean"},"app":{"maxLength":16,"type":"string"},"at":{"type":"number"},"helper":{"type":"boolean"},"miss":{"items":{"maxLength":120,"type":"string"},"maxItems":8,"type":"array"},"mods":{"items":{"maxLength":48,"type":"string"},"maxItems":8,"type":"array"},"topo":{"maxLength":16,"type":"string"},"v":{"maxLength":16,"type":"string"}},"required":["app"],"type":"object"},"type":"tlm"},"tlm.app.core":{"keyed":false,"maxBytes":65536,"owner":"core","schema":{"properties":{"active":{"type":"boolean"},"app":{"maxLength":16,"type":"string"},"at":{"type":"number"},"helper":{"type":"boolean"},"miss":{"items":{"maxLength":120,"type":"string"},"maxItems":8,"type":"array"},"mods":{"items":{"maxLength":48,"type":"string"},"maxItems":8,"type":"array"},"topo":{"maxLength":16,"type":"string"},"v":{"maxLength":16,"type":"string"}},"required":["app"],"type":"object"},"type":"tlm"},"tlm.app.gaming":{"keyed":false,"maxBytes":65536,"owner":"gaming","schema":{"properties":{"active":{"type":"boolean"},"app":{"maxLength":16,"type":"string"},"at":{"type":"number"},"helper":{"type":"boolean"},"miss":{"items":{"maxLength":120,"type":"string"},"maxItems":8,"type":"array"},"mods":{"items":{"maxLength":48,"type":"string"},"maxItems":8,"type":"array"},"topo":{"maxLength":16,"type":"string"},"v":{"maxLength":16,"type":"string"}},"required":["app"],"type":"object"},"type":"tlm"},"tlm.app.nullcloud":{"keyed":false,"maxBytes":65536,"owner":"nullcloud","schema":{"properties":{"active":{"type":"boolean"},"app":{"maxLength":16,"type":"string"},"at":{"type":"number"},"helper":{"type":"boolean"},"miss":{"items":{"maxLength":120,"type":"string"},"maxItems":8,"type":"array"},"mods":{"items":{"maxLength":48,"type":"string"},"maxItems":8,"type":"array"},"topo":{"maxLength":16,"type":"string"},"v":{"maxLength":16,"type":"string"}},"required":["app"],"type":"object"},"type":"tlm"},"tlm.app.parallel":{"keyed":false,"maxBytes":65536,"owner":"parallel","schema":{"properties":{"active":{"type":"boolean"},"app":{"maxLength":16,"type":"string"},"at":{"type":"number"},"helper":{"type":"boolean"},"miss":{"items":{"maxLength":120,"type":"string"},"maxItems":8,"type":"array"},"mods":{"items":{"maxLength":48,"type":"string"},"maxItems":8,"type":"array"},"topo":{"maxLength":16,"type":"string"},"v":{"maxLength":16,"type":"string"}},"required":["app"],"type":"object"},"type":"tlm"},"tlm.beat":{"keyed":true,"maxBytes":4096,"owner":"core","schema":{"properties":{"at":{"type":"number"},"err":{"maxLength":240,"type":"string"},"errAt":{"type":"number"},"id":{"maxLength":48,"type":"string"},"ms":{"minimum":0,"type":"number"},"note":{"maxLength":160,"type":"string"},"off":{"type":"boolean"},"ok":{"type":"boolean"}},"required":["id","at","ok"],"type":"object"},"type":"tlm"},"tlm.care":{"keyed":false,"maxBytes":65536,"owner":"core","schema":{"properties":{"allowFiles":{"type":"boolean"},"at":{"type":"number"},"focus":{"maxLength":32,"type":"string"},"last":{"type":"object"},"load":{"maximum":1,"minimum":0,"type":"number"},"moment":{"type":"object"},"pending":{"type":"array"},"rest":{"properties":{"day":{"maxLength":3,"type":"string"},"from":{"maxLength":5,"type":"string"},"hours":{"type":"integer"},"quiet":{"type":"number"},"sure":{"type":"boolean"}},"type":"object"}},"required":["at","focus","load"],"type":"object"},"type":"tlm"},"tlm.health":{"keyed":false,"maxBytes":65536,"owner":"core","schema":{"properties":{"at":{"type":"number"},"checked":{"type":"number"},"constitution":{"properties":{"hash":{"maxLength":64,"type":"string"},"suspended":{"type":"boolean"},"version":{"type":"integer"}},"type":"object"},"free":{"type":"number"},"reasons":{"items":{"maxLength":300,"type":"string"},"type":"array"},"state":{"enum":["ONLINE","DEGRADED","STORAGE_CRITICAL","RECOVERY"],"type":"string"},"total":{"type":"number"}},"required":["state","at"],"type":"object"},"type":"tlm"},"tlm.mem":{"keyed":false,"maxBytes":65536,"owner":"core","schema":{"properties":{"at":{"type":"number"},"availMB":{"type":"number"},"availPct":{"maximum":100,"minimum":-1,"type":"number"},"pssMB":{"type":"number"},"reason":{"maxLength":120,"type":"string"},"source":{"maxLength":32,"type":"string"},"state":{"enum":["NORMAL","LOW","CRITICAL"],"type":"string"},"totalMB":{"type":"number"},"valid":{"type":"boolean"}},"required":["state","at"],"type":"object"},"type":"tlm"},"tlm.mind":{"keyed":false,"maxBytes":65536,"owner":"core","schema":{"properties":{"at":{"type":"number"},"bytes":{"minimum":0,"type":"integer"},"sections":{"items":{"maxLength":32,"type":"string"},"type":"array"},"version":{"minimum":0,"type":"integer"}},"required":["version","at"],"type":"object"},"type":"tlm"},"tlm.phone":{"keyed":false,"maxBytes":65536,"owner":"core","schema":{"properties":{"at":{"type":"number"},"batt":{"properties":{"health":{"type":"number"},"level":{"type":"number"},"status":{"type":"number"}},"type":"object"},"battery":{"type":"number"},"clk":{"maxLength":8000,"type":"string"},"cpu":{"type":"number"},"disk":{"properties":{"dataFree":{"type":"number"},"dataTotal":{"type":"number"},"sharedFree":{"type":"number"},"sharedTotal":{"type":"number"}},"type":"object"},"gpu":{"type":"number"},"gpuBusy":{"type":"number"},"memAvail":{"type":"number"},"memTotal":{"type":"number"},"net":{"properties":{"rxBytes":{"type":"number"},"rxPackets":{"type":"number"},"txBytes":{"type":"number"},"txPackets":{"type":"number"}},"type":"object"},"psi":{"properties":{"full":{"type":"number"},"some":{"type":"number"}},"type":"object"},"status":{"type":"number"},"swapFree":{"type":"number"},"swapTotal":{"type":"number"},"zones":{"items":{"properties":{"n":{"maxLength":64,"type":"string"},"t":{"type":"number"},"type":{"type":"integer"}},"type":"object"},"type":"array"}},"required":["at","zones"],"type":"object"},"type":"tlm"},"tlm.roster":{"keyed":false,"maxBytes":65536,"owner":"core","schema":{"properties":{"apps":{"properties":{"chat":{"properties":{"miss":{"items":{"maxLength":120,"type":"string"},"maxItems":8,"type":"array"},"mods":{"items":{"maxLength":48,"type":"string"},"maxItems":8,"type":"array"},"seen":{"type":"number"},"status":{"enum":["MISSING","REGISTERED","STALE","DEGRADED","ACTIVE","IDLE"],"type":"string"},"synced":{"type":"boolean"},"version":{"maxLength":24,"type":"string"},"why":{"maxLength":300,"type":"string"}},"required":["status"],"type":"object"},"gaming":{"properties":{"miss":{"items":{"maxLength":120,"type":"string"},"maxItems":8,"type":"array"},"mods":{"items":{"maxLength":48,"type":"string"},"maxItems":8,"type":"array"},"seen":{"type":"number"},"status":{"enum":["MISSING","REGISTERED","STALE","DEGRADED","ACTIVE","IDLE"],"type":"string"},"synced":{"type":"boolean"},"version":{"maxLength":24,"type":"string"},"why":{"maxLength":300,"type":"string"}},"required":["status"],"type":"object"},"nullcloud":{"properties":{"miss":{"items":{"maxLength":120,"type":"string"},"maxItems":8,"type":"array"},"mods":{"items":{"maxLength":48,"type":"string"},"maxItems":8,"type":"array"},"seen":{"type":"number"},"status":{"enum":["MISSING","REGISTERED","STALE","DEGRADED","ACTIVE","IDLE"],"type":"string"},"synced":{"type":"boolean"},"version":{"maxLength":24,"type":"string"},"why":{"maxLength":300,"type":"string"}},"required":["status"],"type":"object"},"parallel":{"properties":{"miss":{"items":{"maxLength":120,"type":"string"},"maxItems":8,"type":"array"},"mods":{"items":{"maxLength":48,"type":"string"},"maxItems":8,"type":"array"},"seen":{"type":"number"},"status":{"enum":["MISSING","REGISTERED","STALE","DEGRADED","ACTIVE","IDLE"],"type":"string"},"synced":{"type":"boolean"},"version":{"maxLength":24,"type":"string"},"why":{"maxLength":300,"type":"string"}},"required":["status"],"type":"object"}},"type":"object"},"at":{"type":"number"},"core":{"maxLength":24,"type":"string"},"topo":{"maxLength":16,"type":"string"}},"required":["at","apps"],"type":"object"},"type":"tlm"},"tlm.trust":{"keyed":false,"maxBytes":65536,"owner":"core","schema":{"properties":{"at":{"type":"number"},"head":{"maxLength":64,"type":"string"},"ok":{"type":"boolean"},"records":{"minimum":0,"type":"integer"}},"required":["records","head","ok"],"type":"object"},"type":"tlm"},"tlm.watch":{"keyed":false,"maxBytes":65536,"owner":"core","schema":{"properties":{"game":{"maxLength":200,"type":"string"},"on":{"type":"boolean"}},"required":["on","game"],"type":"object"},"type":"tlm"},"tlm.work.chat":{"keyed":true,"maxBytes":900000,"owner":"core","schema":{"properties":{"at":{"type":"number"},"code":{"type":"integer"},"err":{"maxLength":4000,"type":"string"},"gate":{"properties":{"port":{"maximum":65535,"minimum":1,"type":"integer"},"role":{"maxLength":32,"type":"string"},"state":{"enum":["waiting","free","allowed","denied","paused"],"type":"string"}},"type":"object"},"kind":{"maxLength":16,"type":"string"},"ms":{"type":"number"},"route":{"properties":{"job":{"maxLength":32,"type":"string"},"measure":{"maxLength":16,"type":"string"},"model":{"maxLength":120,"type":"string"},"order":{"items":{"type":"integer"},"type":"array"},"port":{"maximum":65535,"minimum":0,"type":"integer"},"tried":{"items":{"maxLength":80,"type":"string"},"type":"array"},"why":{"maxLength":400,"type":"string"}},"type":"object"},"state":{"enum":["running","done","error","cancelled"],"type":"string"},"text":{"type":"string"}},"required":["state"],"type":"object"},"type":"tlm"},"tlm.work.core":{"keyed":true,"maxBytes":900000,"owner":"core","schema":{"properties":{"at":{"type":"number"},"code":{"type":"integer"},"err":{"maxLength":4000,"type":"string"},"gate":{"properties":{"port":{"maximum":65535,"minimum":1,"type":"integer"},"role":{"maxLength":32,"type":"string"},"state":{"enum":["waiting","free","allowed","denied","paused"],"type":"string"}},"type":"object"},"kind":{"maxLength":16,"type":"string"},"ms":{"type":"number"},"route":{"properties":{"job":{"maxLength":32,"type":"string"},"measure":{"maxLength":16,"type":"string"},"model":{"maxLength":120,"type":"string"},"order":{"items":{"type":"integer"},"type":"array"},"port":{"maximum":65535,"minimum":0,"type":"integer"},"tried":{"items":{"maxLength":80,"type":"string"},"type":"array"},"why":{"maxLength":400,"type":"string"}},"type":"object"},"state":{"enum":["running","done","error","cancelled"],"type":"string"},"text":{"type":"string"}},"required":["state"],"type":"object"},"type":"tlm"},"tlm.work.gaming":{"keyed":true,"maxBytes":900000,"owner":"core","schema":{"properties":{"at":{"type":"number"},"code":{"type":"integer"},"err":{"maxLength":4000,"type":"string"},"gate":{"properties":{"port":{"maximum":65535,"minimum":1,"type":"integer"},"role":{"maxLength":32,"type":"string"},"state":{"enum":["waiting","free","allowed","denied","paused"],"type":"string"}},"type":"object"},"kind":{"maxLength":16,"type":"string"},"ms":{"type":"number"},"route":{"properties":{"job":{"maxLength":32,"type":"string"},"measure":{"maxLength":16,"type":"string"},"model":{"maxLength":120,"type":"string"},"order":{"items":{"type":"integer"},"type":"array"},"port":{"maximum":65535,"minimum":0,"type":"integer"},"tried":{"items":{"maxLength":80,"type":"string"},"type":"array"},"why":{"maxLength":400,"type":"string"}},"type":"object"},"state":{"enum":["running","done","error","cancelled"],"type":"string"},"text":{"type":"string"}},"required":["state"],"type":"object"},"type":"tlm"},"tlm.work.nullcloud":{"keyed":true,"maxBytes":900000,"owner":"core","schema":{"properties":{"at":{"type":"number"},"code":{"type":"integer"},"err":{"maxLength":4000,"type":"string"},"gate":{"properties":{"port":{"maximum":65535,"minimum":1,"type":"integer"},"role":{"maxLength":32,"type":"string"},"state":{"enum":["waiting","free","allowed","denied","paused"],"type":"string"}},"type":"object"},"kind":{"maxLength":16,"type":"string"},"ms":{"type":"number"},"route":{"properties":{"job":{"maxLength":32,"type":"string"},"measure":{"maxLength":16,"type":"string"},"model":{"maxLength":120,"type":"string"},"order":{"items":{"type":"integer"},"type":"array"},"port":{"maximum":65535,"minimum":0,"type":"integer"},"tried":{"items":{"maxLength":80,"type":"string"},"type":"array"},"why":{"maxLength":400,"type":"string"}},"type":"object"},"state":{"enum":["running","done","error","cancelled"],"type":"string"},"text":{"type":"string"}},"required":["state"],"type":"object"},"type":"tlm"},"tlm.work.parallel":{"keyed":true,"maxBytes":900000,"owner":"core","schema":{"properties":{"at":{"type":"number"},"code":{"type":"integer"},"err":{"maxLength":4000,"type":"string"},"gate":{"properties":{"port":{"maximum":65535,"minimum":1,"type":"integer"},"role":{"maxLength":32,"type":"string"},"state":{"enum":["waiting","free","allowed","denied","paused"],"type":"string"}},"type":"object"},"kind":{"maxLength":16,"type":"string"},"ms":{"type":"number"},"route":{"properties":{"job":{"maxLength":32,"type":"string"},"measure":{"maxLength":16,"type":"string"},"model":{"maxLength":120,"type":"string"},"order":{"items":{"type":"integer"},"type":"array"},"port":{"maximum":65535,"minimum":0,"type":"integer"},"tried":{"items":{"maxLength":80,"type":"string"},"type":"array"},"why":{"maxLength":400,"type":"string"}},"type":"object"},"state":{"enum":["running","done","error","cancelled"],"type":"string"},"text":{"type":"string"}},"required":["state"],"type":"object"},"type":"tlm"}},"topo":"cab4e20fdb45"};
  /*PORTS-END*/
  var ME = String(W.MERIDIAN_APP || "");

  function data() { try { return W.MeridianData && String(MeridianData.available()) === "1" ? MeridianData : null; } catch (e) { return null; } }
  function port(name) { return TOPOLOGY.ports && TOPOLOGY.ports[name] || null; }
  function servers() { return (TOPOLOGY.models && TOPOLOGY.models.servers) || {}; }
  /** the first server of this role, or 0. The numbers live in the generated table, not in the pages. */
  function model(role) {
    var s = servers(), ks = Object.keys(s).sort();
    for (var i = 0; i < ks.length; i++) if (s[ks[i]].role === role) return Number(ks[i]);
    return 0;
  }
  function named(name) {
    var s = servers(), ks = Object.keys(s);
    for (var i = 0; i < ks.length; i++) if (s[ks[i]].name === name) return Number(ks[i]);
    return 0;
  }

  /* the JSON Schema keywords the topology uses (the same check as PortRules.validate) */
  function isType(t, v) {
    if (t === "object") return v !== null && typeof v === "object" && !Array.isArray(v);
    if (t === "array") return Array.isArray(v);
    if (t === "integer") return typeof v === "number" && isFinite(v) && Math.floor(v) === v;
    if (t === "number") return typeof v === "number" && isFinite(v);
    if (t === "null") return v === null;
    return typeof v === t;
  }
  function validate(s, v, at) {
    if (!s || typeof s !== "object") return "";
    if (s.type && !isType(s.type, v)) return at + " should be " + s.type;
    if (s["enum"] && s["enum"].indexOf(v) < 0) return at + " is not one of " + JSON.stringify(s["enum"]);
    if (typeof v === "number") { if (s.minimum != null && v < s.minimum) return at + " is below " + s.minimum; if (s.maximum != null && v > s.maximum) return at + " is above " + s.maximum; }
    if (typeof v === "string" && s.maxLength != null && v.length > s.maxLength) return at + " is longer than " + s.maxLength;
    if (isType("object", v)) {
      var i, k;
      if (s.required) for (i = 0; i < s.required.length; i++) if (!(s.required[i] in v)) return at + "." + s.required[i] + " is missing";
      if (s.properties) for (k in v) if (Object.prototype.hasOwnProperty.call(s.properties, k)) { var e = validate(s.properties[k], v[k], at + "." + k); if (e) return e; }
    }
    if (Array.isArray(v) && s.items) for (var j = 0; j < v.length; j++) { var e2 = validate(s.items, v[j], at + "[" + j + "]"); if (e2) return e2; }
    return "";
  }
  /* null when allowed, else why not (the same rules Core applies) */
  function check(op, name, value) {
    var p = port(name);
    if (!p) return "undeclared port " + name + " (add it to bus/ports/conf/ports.json)";
    if (op === "pub") { if (p.type !== "tlm" && p.type !== "prm") return name + " is a " + p.type + " port"; if (p.owner !== ME) return ME + " does not own " + name + " (owner: " + p.owner + ")"; if (p.keyed) return name + " is keyed: only its owner's native side writes it"; }
    if (op === "send" && p.type !== "cmd") return name + " is not a cmd port";
    if (op === "send" && value && value.kind === "qa" && ME !== "core") return "only Core sends qa to an app";   /* Self-Test's page hook; Core checks it too */
    if (op === "log" && p.type !== "evr") return name + " is not an evr port";
    if (op === "take") return p.type !== "cmd" ? name + " is not a cmd port" : p.owner !== ME ? "only " + p.owner + " clears " + name : null;
    var json; try { json = JSON.stringify(value); } catch (e) { return "not JSON"; }
    if (json == null) return "no value";
    var max = p.maxBytes || 65536;
    if (json.length > max) return "value over " + max + " bytes";
    return validate(p.schema, value, "$") || null;
  }
  function answer(s) { var r = null; try { r = JSON.parse(s || "null"); } catch (e) { } return r && typeof r === "object" ? r : { ok: false, why: "Meridian Core did not answer (is it installed and up to date?)" }; }
  var beats = {};   /* 3.0.32: the last beat this page appended per node */
  function write(op, name, value) {
    var why = check(op, name, value);
    if (why) { try { console.warn("MeridianBus " + op + " " + name + ": " + why); } catch (e) { } return { ok: false, why: why }; }
    var D = data(); if (!D) return { ok: false, why: "Meridian Core is not installed" };
    if (typeof D[op] !== "function") return { ok: false, why: "this app's Core bridge has no " + op };
    try { return answer(op === "take" ? D.take(name, value == null ? "" : String(value)) : D[op](name, JSON.stringify(value))); } catch (e) { return { ok: false, why: String(e) }; }
  }

  /* ---------- read and subscribe ---------- */
  function read(name, key) {   /* key: the entry of a keyed port */
    var D = data(); if (!D || !port(name)) return null;
    try { var env = JSON.parse(D.get("port." + name, key == null ? "v" : String(key)) || "null"); return env && typeof env === "object" && "data" in env ? env : null; } catch (e) { return null; }
  }
  /* cmd and evr: every entry, oldest first, as {seq, at, from, data, key}. "from" is the app Core saw calling; data.from
     is set to it, so a message cannot claim to be from another app */
  function inbox(name) {
    var D = data(); if (!D || !port(name)) return [];
    var o = {}; try { o = JSON.parse(D.list("port." + name) || "{}"); } catch (e) { o = {}; }
    return Object.keys(o).map(function (k) { try { var e = JSON.parse(o[k]); e.key = k; if (e.data && typeof e.data === "object") e.data.from = e.from; return e; } catch (x) { return null; } })
      .filter(Boolean).sort(function (a, b) { return (a.seq || 0) - (b.seq || 0); });
  }
  var subs = {}, seen = {};
  function fire(name) {
    var list = subs[name]; if (!list || !list.length) return;
    var p = port(name), env;
    if (p && p.keyed) { list.slice().forEach(function (f) { try { f(); } catch (e) { } }); return; }
    if (p && (p.type === "cmd" || p.type === "evr")) { var all = inbox(name); env = all.length ? all[all.length - 1] : null; }
    else env = read(name);
    if (!env || env.seq === seen[name]) return;
    seen[name] = env.seq;
    list.slice().forEach(function (f) { try { f(env.data, env); } catch (e) { } });
  }
  function subscribe(name, fn) {
    if (!port(name)) { try { console.warn("MeridianBus subscribe: undeclared port " + name); } catch (e) { } return function () { }; }
    (subs[name] = subs[name] || []).push(fn);
    var D = data(); try { if (D && D.watch) D.watch("port." + name); } catch (e) { }
    var env = !port(name).keyed && (port(name).type === "tlm" || port(name).type === "prm") ? read(name) : null;
    if (env) { seen[name] = env.seq; try { fn(env.data, env); } catch (e) { } }
    return function () { subs[name] = (subs[name] || []).filter(function (f) { return f !== fn; }); };
  }

  /* the one dispatcher for Core's change notices; the app's own handler keeps getting all of them */
  var prev = W.__meridianData;
  function onData(ns) {
    ns = String(ns || "");
    if (ns.indexOf("port.") === 0) fire(ns.slice(5));
    if (typeof prev === "function") return prev.apply(this, arguments);
  }
  try { Object.defineProperty(W, "__meridianData", { configurable: true, get: function () { return onData; }, set: function (fn) { if (fn !== onData) prev = fn; } }); }
  catch (e) { W.__meridianData = onData; }

  function coreWakes() { try { var e = read("cap.now"); return !!(e && e.data && e.data.wake); } catch (x) { return false; } }
  W.MeridianBus = {
    publish: function (name, value) { return write("pub", name, value); },
    send: function (name, value) { return write("send", name, value); },
    log: function (what, level) { return write("log", "evr.log", { what: String(what).slice(0, 200), level: level || "info" }); },
    record: function (name, value) { return write("log", name, value); },   /* 3.0.00: any evr port (evr.outcome, evr.adapter) */
    /* 3.0.32 the pulse of one of this app's nodes (bus/organism/conf/organism.json): it ran, ended
       well or not (err: why), took ms. Appended to evr.beat only when ok or the error changes, or at most every 10 minutes;
       Core takes the newest per node, and only from the app the node lives in. */
    beat: function (id, ok, ms, note, err) {
      var now = Date.now(), last = beats[id], e = ok ? "" : String(err || "failed").slice(0, 240);
      if (last && last.ok === !!ok && last.err === e && now - last.at < 600000) return { ok: true, skipped: true };
      var b = { id: String(id), at: now, ok: !!ok, ms: Math.max(0, Number(ms) || 0) };
      if (note) b.note = String(note).slice(0, 160);
      if (!ok) { b.err = e; b.errAt = now; } else if (last && last.lastErr) { b.err = last.lastErr; b.errAt = last.lastErrAt; }
      var r = write("log", "evr.beat", b);
      if (r && r.ok !== false) beats[id] = { ok: !!ok, err: e, at: now, lastErr: ok ? (last && last.lastErr) || "" : e, lastErrAt: ok ? (last && last.lastErrAt) || 0 : now };
      return r;
    },
    /* the organism (bus/ports/conf/ports.json): its nodes and declared edges, the same table Core's Organism.java is generated from */
    organism: function () { return TOPOLOGY.organism || { nodes: [], edges: [] }; },
    take: function (name, key) { return write("take", name, key); },   /* key from inbox(); none: all entries */
    /* 3.0.00 Wake: work for another app, through Core. The message goes to cmd.<app> with wake: true and Core opens that app
       (the apps stay closed to keep memory free; Core is the one process that always runs). Only a Core that cannot open apps
       (cap.now without wake: an older Core, or its helper is not running) leaves it to this app, the old way. */
    work: function (app, msg) {
      var r = write("send", "cmd." + app, Object.assign({}, msg || {}, { wake: true }));
      if (r && r.ok && !coreWakes()) { try { var pk = TOPOLOGY.apps[app]; if (pk && W.MeridianPhone && MeridianPhone.openApp) MeridianPhone.openApp(pk); } catch (e) { } }
      return r;
    },
    coreWakes: function () { return coreWakes(); },
    read: read, inbox: inbox, subscribe: subscribe,
    /* 3.0.30: the model servers and jobs (engine/router/conf/jobs.json and ports/); Core's ModelGate routes from the same table */
    models: function () { return TOPOLOGY.models || null; },
    model: model, named: named,
    check: check, ports: function () { return TOPOLOGY; }, me: function () { return ME; },
    /* 3.0.15: the fingerprint of the topology this copy was built with (tools/gen/genports.py); the check-in sends it to Core */
    topo: function () { return String(TOPOLOGY.topo || ""); }
  };
})();

/* MERIDIAN_REACH: an ask for an engine that is not on this page (MeridianEngines, kernel/page) goes to Meridian Core and comes
   back as the engine's reply (Core's side: bus/ports AskDesk). Two halves, both in every app:

   the app that asks   Core's work service gets the ask as a job (kind "ask"; Core's own page: ask.run), so Android says which app
                       it is, a job's Stop cancels it, and the reply is this app's job record (tlm.work.APP). Only asks in
                       conf/ports.json "asks" go. The page's masker takes every secret out first and keeps it here: the text
                       that leaves has <SECRET-1> in its place, and what comes home has the owner's own value back, so a file
                       that was repaired in another app still holds its key and the key never left this app.
   the app that has it Core puts the ask on cmd.ask.APP. This page takes it at once (that is how Core knows it runs), runs it like
                       an ask of its own but marked far, and puts the reply on Core's port. An ask older than FRESH_MS is one
                       whose asker is gone: it is taken away and not run. */
(function () {
  "use strict";
  var W = window, E = W.MeridianEngines, B = W.MeridianBus;
  if (!E || !B || !E.carry) return;
  var ME = B.me(), MAX = 200000, FRESH_MS = 15000, seq = 0;
  var ASKS = B.ports().asks || {};
  function json(s) { try { return JSON.parse(s); } catch (e) { return null; } }
  function no(why, state) { return { state: state || "failed", output: null, why: why }; }

  /* ---------- the owner's secrets stay here ----------
     Each masked piece is found again between the text the masker left as it was. A text where that does not add up to the very
     same text goes out masked for good when it is only read, and stops the ask when it is a file that has to come home whole. */
  function veil(s, kept, whole, name) {
    var M = MeridianPage.need("secrets"); if (!M) return s;
    if (s && name && M.secretName(name)) { kept.push(s); return "<SECRET-" + kept.length + ">"; }   /* a field called password, token ... */
    var m = M.mask(s); if (m === s) return s;
    var key = /-----BEGIN [A-Z ]*PRIVATE KEY( BLOCK)?-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY( BLOCK)?-----|$)/g, own = [];
    function put(x) { own.push(x); return "<SECRET-" + (kept.length + own.length) + ">"; }
    var t = s.replace(key, put), parts = M.mask(t).split("<SECRET>"), at = 0, out = "", fits = t.indexOf(parts[0]) === 0;
    if (fits) { out = parts[0]; at = parts[0].length; }
    for (var i = 1; fits && i < parts.length; i++) {
      var p = parts[i], j = i === parts.length - 1 ? t.length - p.length : p ? t.indexOf(p, at + 1) : -1;
      if (j <= at || t.substr(j, p.length) !== p) { fits = false; break; }
      out += put(t.slice(at, j)) + p; at = j + p.length;
    }
    if (fits && out.split(/<SECRET-\d+>/).every(function (x) { return M.mask(x) === x; })) { Array.prototype.push.apply(kept, own); return out; }
    if (whole) throw new Error("a file holds a secret that could not be set aside safely, so nothing was sent. Take it out of the file, or do this in the app that has the engine");
    return m;
  }
  function deep(v, f, name) {
    if (typeof v === "string") return f(v, name);
    if (Array.isArray(v)) return v.map(function (x) { return deep(x, f, name); });
    if (v && typeof v === "object") { var o = {}; Object.keys(v).forEach(function (k) { if (v[k] !== undefined && typeof v[k] !== "function") o[k] = deep(v[k], f, k); }); return o; }
    return v;
  }
  function unveil(v, kept) { return deep(v, function (s) { return s.replace(/<SECRET-(\d{1,4})>/g, function (a, n) { var x = kept[n - 1]; return x === undefined ? a : /^<SECRET-\d+>$/.test(x) ? a : x; }); }); }

  /* ---------- the app that asks ---------- */
  var OPEN_CORE = "Meridian Core carries this to the app that can do it, and Core is not there. Open Meridian Core once, then ask again.";
  function throughCorePage(id, body, ctx) {
    return new Promise(function (done) {
      var cb = "__mreach_" + (++seq);
      W[cb] = function (out) { delete W[cb]; var r = json(out); done(r && r.state ? r : no(r && r.why || "Core did not answer.")); };
      if (ctx.signal) ctx.signal.addEventListener("abort", function () { try { W.MeridianCore.call("ask.stop", JSON.stringify({ id: id })); } catch (e) { } });
      try { W.MeridianCore.start("ask.run", JSON.stringify({ id: id, body: body }), cb); } catch (e) { delete W[cb]; done(no("Core did not take the question.")); }
    });
  }
  function throughWork(id, body, ctx) {
    var J = W.MeridianWork, port = "tlm.work." + ME;
    if (!J || typeof J.start !== "function" || String(J.available ? J.available() : "1") !== "1") return Promise.resolve(no(OPEN_CORE, "refused"));
    return new Promise(function (done) {
      var off = null, tick = null, over = false;
      function end(r) { if (over) return; over = true; if (off) off(); if (tick) tick.stop(); done(r); }
      function look() {
        var env = B.read(port, id), d = env && env.data; if (!d || d.state === "running") return;
        if (d.state === "cancelled") { end(no("stopped", "stopped")); return; }
        var r = d.state === "done" ? json(d.text) : null;
        end(r && r.state ? r : no(d.err || "Core's answer could not be read."));
      }
      if (ctx.signal) ctx.signal.addEventListener("abort", function () { if (!over) { try { J.cancel(id); } catch (e) { } end(no("stopped", "stopped")); } });
      off = B.subscribe(port, look);
      tick = W.MeridianClock.every(3, look, { name: "bus.reach", hidden: true });   /* a notice can be missed while the app sleeps */
      if (J.start("ask", id, JSON.stringify({ body: body })) !== "ok") end(no(OPEN_CORE, "refused"));
    });
  }
  function send(engine, ask, input, ctx) {
    var kept = [], clean;
    try { clean = deep(input || {}, function (s, k) { return veil(s, kept, k === "text" || k === "broken", k); }); } catch (e) { return Promise.resolve(no(String(e.message || e) + ".", "refused")); }
    var body = JSON.stringify({ engine: engine, ask: ask, input: clean, run: ctx.run, seconds: Math.max(1, Math.floor(ctx.left())) });
    if (body.length > MAX) return Promise.resolve(no("This is too large to go between apps (" + Math.ceil(body.length / 1000) + " thousand characters, at most " + MAX / 1000 + "). Send fewer or smaller files, or do it in the app that has the engine.", "refused"));
    var id = "ask-" + Date.now().toString(36) + "-" + (++seq);
    return (ME === "core" ? throughCorePage(id, body, ctx) : throughWork(id, body, ctx)).then(function (r) { return kept.length && r.output ? Object.assign({}, r, { output: unveil(r.output, kept) }) : r; });
  }
  E.carry({ can: function (k) { return Object.prototype.hasOwnProperty.call(ASKS, k); }, send: send });

  /* ---------- the app that has the engine ---------- */
  var running = {}, PORT = "cmd.ask." + ME;
  B.reaching = function () { return Object.keys(running).length; };   /* asks of other apps this one works on now */
  function back(id, r) {
    var body = JSON.stringify(r);
    if (body.length > MAX) body = JSON.stringify(no("The answer is too large to go between apps (" + Math.ceil(body.length / 1000) + " thousand characters, at most " + MAX / 1000 + "). Do it in the app that has the engine."));
    (function again(n) {
      var s = B.send("cmd.ask.core", { kind: "ask-answer", id: id, body: body });
      if ((!s || !s.ok) && n < 5) setTimeout(function () { again(n + 1); }, 800 * n);
    })(1);
  }
  /* while it works for another app this one says so to Core every 45 s, so Android lets it finish in the background; a lease
     that is not said again ends by itself */
  var held = null;
  function hold() { try { if (W.MeridianWork && W.MeridianWork.lease) W.MeridianWork.lease(true, "An answer for another Meridian app"); } catch (e) { } }
  function holding() {
    var n = Object.keys(running).length;
    if (n && !held) { hold(); held = W.MeridianClock.every(45, hold, { name: "bus.reach-lease", hidden: true }); }
    else if (!n && held) {
      held.stop(); held = null;
      /* the answer is given: said at once, or Core shows this app at work until the lease runs out by itself, minutes after its
         last answer (S26, 28 December). A run of the app's own keeps it (front/steps keepOn says so again) */
      setTimeout(function () {
        if (held) return; var S = null, own = false; try { S = W.MeridianPage ? W.MeridianPage.need("steps.sheet") : null; own = !!(S && S.keepOn && S.keepOn(true)); } catch (e) { }
        if (!own) try { if (W.MeridianWork && W.MeridianWork.lease) W.MeridianWork.lease(false, ""); } catch (e) { }
      }, 1500);
    }
  }
  var aside = false;   /* the app's screen is open now and takes what comes; this page only finishes what it has (front/parallel engine.html) */
  /* the engines sign up one file after another while the page is read: an ask taken before the last one is there would be told
     "this app has no such engine" by the app that has it */
  function reading() { return !!W.document && W.document.readyState === "loading"; }
  function take() {
    if (reading()) return;
    B.inbox(PORT).forEach(function (env) {
      var m = env && env.data; if (!m) return;
      var mine = m.kind === "ask-stop" ? !!running[m.id] : !aside;
      if (!mine && Date.now() - Number(env.at) <= FRESH_MS) return;   /* the app's other page may have it; what nobody took is cleared later */
      B.take(PORT, env.key);
      if (env.from !== "core") return;
      if (m.kind === "ask-stop") { if (running[m.id]) E.stop(running[m.id]); return; }
      if (m.kind !== "ask" || running[m.id] || Date.now() - Number(env.at) > FRESH_MS) return;
      var q = json(m.body) || {}, run = "far-" + m.id;
      running[m.id] = run; holding();
      var p; try { p = E.ask(String(q.engine), String(q.ask), q.input || {}, { from: String(q.from || "") , run: run, seconds: Number(q.seconds) || 60, far: true }); } catch (e) { p = Promise.resolve(no("This version of the app does not know that question. Update the apps to the same version.", "refused")); }
      p.then(function (r) { delete running[m.id]; holding(); back(m.id, r); });
    });
  }
  if (ME && ME !== "core") { B.subscribe(PORT, take); if (reading()) W.document.addEventListener("DOMContentLoaded", take); else setTimeout(take, 0); }
  W.MeridianReach = { asks: function () { return Object.keys(ASKS); }, _take: take, aside: function (on) { aside = !!on; if (!aside) take(); }, working: function () { return Object.keys(running).length; } };
})();
