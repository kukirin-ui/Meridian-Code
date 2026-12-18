/* NullCloud Studio cancellation and trust-boundary regressions. */
"use strict";
const K = require("../../../tools/check/testkit.js");
/* the phone gives the page its NC bridge (NullShell); a stand-in here, its calls are set where a check needs them */
const NC = new Proxy({}, { get: (o, k) => k in o ? o[k] : (typeof k === "string" ? () => "" : undefined) });   /* every call answers "" until a check sets it */
const n = K.app("nullcloud", { window: { NC } });
let fails = 0;
const ok = (c, name, extra) => { console.log((c ? "ok   " : "FAIL ") + name + (!c && extra ? " | " + extra : "")); if (!c) fails++; };

(async function () {
  n.run(`(function () {
    window.__gets = []; window.__cancels = []; window.__drops = []; window.__pending = "";
    window.MeridianStudio = {
      get: function (id, url) { __gets.push(url); __pending = id; },
      cancel: function (id) { __cancels.push(id); },
      drop: function (id) { __drops.push(id); },
      part: function () { return ""; }
    };
    window.MeridianMind = { available: function () { return false; } };
  })()`);

  n.run("NcStudio.setMode('OFF')");
  const offline = await n.run("NcStudio.search('offline guard')");
  ok(offline && offline.ok === false && /OFF/.test(offline.why) && n.run("__gets.length") === 0,
    "OFF refuses a new provider request before the Android bridge is called");

  n.run("NcStudio.setMode('ACTIVE')");
  const running = n.run("NcStudio.learn('cancellation regression')");
  const pendingId = n.run("__pending");
  n.run("NcStudio.setMode('OFF')");
  const stopped = await running;
  ok(!!pendingId && n.run("__cancels.length") === 1 && n.run("__cancels[0]") === pendingId,
    "OFF sends cancellation for the active native request");
  ok(stopped && stopped.ok === false && /Stopped|OFF/.test(stopped.why || ""),
    "OFF settles the active Learn operation as stopped, not completed");

  n.run("ncStudioGot(" + JSON.stringify(pendingId) + ", {status:200, parts:1})");
  ok(n.run("__drops.filter(function (id) { return id === " + JSON.stringify(pendingId) + "; }).length") === 2,
    "a late callback after cancellation is ignored and its native body is dropped");

  const check = n.run("NcStudio.check('A claim without a source. Another claim [3].', 1)");
  ok(check && check.unsourced.length === 1 && check.dangling.length === 1 && check.dangling[0] === 3
    && check.verification === "not_performed" && check.supportVerified === false,
    "citation structure is checked without claiming semantic source verification");

  /* Stop while pending web-pane sources are being read: planning must not continue into the model. */
  n.run("NcStudio.setMode('ACTIVE')");
  n.run("ncStudioAdd({url:'https://example.com/pending',title:'Pending source'})");
  const pendingRead = n.run("NcStudio.plan('pending source','report')");
  const readId = n.run("__pending");
  n.run("NcStudio.stop()");
  const readStopped = await pendingRead;
  ok(!!readId && readStopped && readStopped.ok === false && /Stopped/.test(readStopped.why || ""),
    "Stop during pending-source reading prevents Write planning from continuing");
  
  /* Read is separate from the Studio's OFF/stop state, but its own Stop must cancel its active bridge fetch. */
  n.run("NcStudio.setMode('ACTIVE')");
  const stoppedLearnForRead = n.run("NcStudio.learn('reader after Studio stop')");
  const learnForReadId = n.run("__pending");
  n.run("NcStudio.stop()");
  await stoppedLearnForRead;
  n.run("NcStudio.setMode('OFF')");
  const beforeReaderGet = n.run("__gets.length");
  const readerFetch = n.run("NcStudio.fetch('https://example.com/read-after-stop')");
  const readerId = n.run("__pending");
  const afterReaderGet = n.run("__gets.length");
  n.run("NcStudio.cancelFetches('Read stopped.')");
  const readerStopped = await readerFetch;
  ok(!!learnForReadId && !!readerId && afterReaderGet === beforeReaderGet + 1
    && readerStopped && readerStopped.cancelled === true && /Read stopped/.test(readerStopped.error || ""),
    "Read can fetch after a Studio Stop/OFF, and its own Stop cancels the bridge request");

  n.run(`state.pdf = null; state.src = "https://example.com/not-found";
  window.__readFallbackCalls = 0;
  window.NcStudio.fetch = function () { return Promise.resolve({status:404,error:"not found"}); };
  window.fetchPage = function () { window.__readFallbackCalls++; return Promise.resolve({status:200,text:"unexpected retry"}); };`);
  const failedRead = await n.run("getSource()");
  ok(failedRead && failedRead.ok === false && n.run("__readFallbackCalls") === 0,
    "a definitive failed Studio Read response is not fetched a second time through the fallback");

  n.run(`window.MeridianMind = { available: function () { return false; } };
  window.__llmCalls = 0;
  window.pickRoute = function () { return { ctx: 8192 }; };
  window.llmStream = function () { window.__llmCalls++; return Promise.resolve({ok:true,text:"## Unsupported plan"}); };`);
  const unreadOnly = await n.run("NcStudio.plan('pending source','report')");
  ok(unreadOnly && unreadOnly.ok === false && /No sources/.test(unreadOnly.why || "")
    && n.run("__llmCalls") === 0,
    "unread or contentless local research entries are never passed to Write as sources");

  n.run("NcStudio.setMode('ACTIVE')");
  n.run("ncStudioAdd({url:'https://example.com/truncated',title:'Truncated source'})");
  const truncatedPlan = n.run("NcStudio.plan('truncated source','report')");
  const truncatedId = n.run("__pending");
  n.run("ncStudioGot(" + JSON.stringify(truncatedId) + ", {status:200,truncated:true,parts:0})");
  const truncatedResult = await truncatedPlan;
  const truncatedEntry = n.run("NcStudio.state().research.filter(function (r) { return r.url === 'https://example.com/truncated'; })[0]");
  ok(!!truncatedId && truncatedResult && truncatedResult.ok === false && /No sources/.test(truncatedResult.why || "")
    && truncatedEntry && truncatedEntry.unread === true && truncatedEntry.pending === false,
    "truncated pending pages remain unread and are not saved as complete Write sources");

  /* A model callback that arrives after Stop must not create a successful draft. */
  n.run(`window.MeridianMind = {
    available: function () { return true; },
    query: function () { return { hits: [{ title: "Source", url: "https://example.org/source", text: "A sufficiently long source paragraph describing the subject and its relevant details for a research report." }] }; }
  };
  window.pickRoute = function () { return { ctx: 8192 }; };
  window.llmStream = function () { return new Promise(function (resolve) { window.__resolveLLM = resolve; }); };`);
  const planning = n.run("NcStudio.plan('late model response','report')");
  /* the plan reads the pending pages first (readPending), then asks the model: Stop comes while the model is answering */
  for (let i = 0; i < 50 && !n.run("typeof window.__resolveLLM === 'function'"); i++) await new Promise((r) => setImmediate(r));
  ok(n.run("typeof window.__resolveLLM === 'function'"), "the plan reached the model before Stop");
  n.run("NcStudio.stop()");
  n.run("__resolveLLM({ok:true,text:'## A plan: details'})");
  const planStopped = await planning;
  const studioState = n.run("NcStudio.state()");
  ok(planStopped && planStopped.ok === false && /Stopped/.test(planStopped.why || "")
    && studioState.draft === null && studioState.running === false,
    "late successful model response cannot publish a draft after Stop");

  /* A quota failure caused by the new item must not erase the existing Library. */
  n.run(`window.__librarySetItem = localStorage.setItem;
  localStorage.setItem = function (key, value) {
    if (key === "nc16-library" && JSON.parse(value).some(function (x) { return x.title === "oversized regression"; })) {
      var e = new Error("quota"); e.name = "QuotaExceededError"; e.code = 22; throw e;
    }
    return window.__librarySetItem.call(localStorage, key, value);
  };
  state.library = [{id:"existing-note",title:"Existing saved note",action:"report",url:"",output:"safe",at:""}];
  localStorage.setItem("nc16-library", JSON.stringify(state.library));`);
  const librarySaved = n.run("addToLibrary({title:'oversized regression',action:'report',output:'large'})");
  const libraryAfter = n.run("JSON.parse(localStorage.getItem('nc16-library'))");
  ok(librarySaved === false && libraryAfter.length === 1 && libraryAfter[0].id === "existing-note"
    && n.run("state.library.length") === 1 && n.run("state.library[0].id") === "existing-note",
    "failed oversized Library save preserves existing saved entries");
  n.run("localStorage.setItem = window.__librarySetItem");

  /* Model presets share one persisted download slot; starting a second must not orphan the first. */
  n.run("cfg.dl = {id:'active-download',dm:'download-1'}; window.__downloadCalls = 0; NC.download = function () { window.__downloadCalls++; return 'new-download'; };");
  n.run("startDownload(CATALOG[0].id)");
  const blockedPreset = n.run("presetCard(CATALOG[1], false, 8)");
  ok(n.run("__downloadCalls") === 0 && n.run("cfg.dl.id") === "active-download"
    && /Another download is running/.test(blockedPreset) && /disabled/.test(blockedPreset),
    "model page blocks overlapping downloads without replacing the active download record");

  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch(function (e) { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
