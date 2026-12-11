/* MERIDIAN_PAGE  meridian-page.js: how a lower part of an app's page reaches a higher part without depending on it.

   Every app's page is one global scope. A lower part (an engine station's page code, the theme, the family shell) used to
   look for a higher part's global and use it when it was there (window.MeridianPortWin && ..., typeof render ===
   "function"): a dependency upwards, hidden behind a test. Now the higher part hands it in under a name in CAPS, and the
   lower part asks for it by that name:

     MeridianPage.provide(cap, getter)   the owner hands in a getter (so a value it replaces later, like an app's prefs,
                                         is still the current one when asked)
     MeridianPage.need(cap)              the current value, or undefined when this app has none (the caller goes on
                                         without it, as it did before: typeof MeridianPage.need(c) === "function" ...)
     MeridianPage.has(cap)               whether this app hands it in
     MeridianPage.stub(cap, value)       for a self-test only: give value instead until unstub(cap), which puts back what
     MeridianPage.unstub(cap)            the owner handed in (however many stubs came in between)

   CAPS: cap -> [the station that hands it in ("app" = each app's own page: front/<app>, or front/chat-kit for Chat's
   shared state), what it is]. tools/jsgraph.js reads every provide/need with a literal name; tools/jsdeps.py fails on a
   name that is not in CAPS, on a provide from another station than CAPS says, and on a need nobody provides in any app.
   Loaded first in every app. */
(function (W) {
  "use strict";
  if (W.MeridianPage) return;
  var CAPS = {
    "app.prefs": ["app", "the app's settings object (was the global prefs)"],
    "app.applyPref": ["app", "apply one setting: applyPref(key) (was the global applyPref)"],
    "app.applySkin": ["app", "apply the app's skin (was the global applySkin)"],
    "app.applyChrome": ["app", "apply the window chrome (Chat) (was the global applyChrome)"],
    "app.render": ["app", "draw the app's current screen again (was the global render)"],
    "app.state": ["app", "the app's state object (NullCloud) (was the global state)"],
    "app.busy": ["app", "whether the app is working right now (was the global busy)"],
    "app.live": ["app", "the app's live readings (was the global live)"],
    "app.view": ["app", "the app's current screen (was the global view)"],
    "app.more": ["app", "the app's open 'more' panel (was the global more)"],
    "app.still": ["app", "the app asked for no motion (was the global MFX_STILL)"],
    "app.back": ["app", "go one screen back (was the global navBack)"],
    "app.go": ["app", "open a screen: go(name) (was the global go)"],
    "app.phone": ["app", "NullCloud's phone bridge (was the global Phone)"],
    "app.settings": ["app", "open the app's settings (was the global mshellSettings)"],
    "chat.portwin": ["front/chat", "Chat's port windows (was the global MeridianPortWin)"],
    "chat.live": ["front/chat", "the live window of a benchmark (was the global MeridianLive)"],
    "chat.phonepage": ["front/chat", "Chat's Phone page (temperatures, heat guard) (was the global PhonePage)"],
    "chat.phonefocus": ["front/chat", "quiet the phone before a model loads (was the global PhoneFocus)"],
    "chat.teacherItemSlots": ["front/chat", "the teacher's item slots (was the global teacherItemSlots)"],
    "chat.teacherReady": ["front/chat", "whether the teacher is ready (was the global teacherReady)"],
    "rescue.teacherItems": ["agent/rescue", "the teacher's items (was the global teacherItems)"],
    "shell.watch": ["front/shell", "the family's Termux window and status line (was the global MeridianWatch)"],
    "shell.roster": ["front/shell", "which family apps are on this phone (was the global MeridianRoster)"],
    "shell.links": ["front/shell", "the family's links (was the global MeridianLinks)"],
    "shell.familyui": ["front/shell", "the family shell's UI (was the global MeridianFamilyUi)"],
    "shell.deck": ["front/shell", "the family's deck (was the global MeridianDeck)"],
    "parallel.autofeed": ["front/parallel", "Parallel's Auto feed (was the global MeridianAutoFeed)"],
    "theme.sound": ["front/theme", "the family's sounds (was the global MfxSound)"],
    "theme.gl": ["front/theme", "the living background (was the global MfxGL)"],
    "build.tweakspro": ["engine/build-manager", "Tweaks > Build (was the global TweaksPro)"],
    "bench.specVerdict": ["engine/bench-runner", "a speculative-decoding test's verdict as text (was the global specVerdict)"],
    "bench.modellab": ["engine/bench-runner", "Model Lab (was the global ModelLab)"],
    "bench.autotune": ["engine/bench-runner", "Auto-tweak (was the global MeridianAutoTune)"],
    "store.hfBody": ["engine/model-store", "the Hugging Face search page (was the global hfBody)"],
    "store.wireHf": ["engine/model-store", "wire the Hugging Face search page (was the global wireHf)"],
    "residency.alone": ["engine/residency-manager", "free the other ports before a test (was the global fwAlone)"],
    "residency.syncSoon": ["engine/residency-manager", "sync the ports' residency soon (was the global fwSyncSoon)"],
    "search.model": ["engine/search-index", "the search model (was the global MeridianSearchModel)"],
    "search.embedding": ["engine/search-index", "the embedding search (was the global MeridianEmbeddingSearch)"],
    "catalog.moe": ["engine/model-catalog", "the MoE master (was the global MeridianMoE)"],
    "adapters": ["engine/adapter-manager", "LoRA adapter slots (was the global MeridianAdapters)"],
    "speed.predictor": ["engine/speed-predictor", "the speed predictor (was the global MeridianSpeed)"],
    "fit.store": ["engine/fit", "the fits that ran (was the global fitStore)"],
    "learn.trainAll": ["library/learn-export", "what was learned, as training rows (was the global trainAll)"],
    "taskkiller.stopApps": ["hardware/task-killer", "stop apps to free memory (was the global MeridianStopApps)"],
    "system.clock": ["hardware/system", "the phone's clock readings (was the global MClock)"],
    "secrets": ["core/secrets", "the family's secrets (was the global MeridianSecrets)"],
    "net.offline": ["phone/net-switch", "the internet switch (was the global MeridianOffline)"],
    "lab.modules": ["lab/android", "the Android Lab's module versions (was the global MeridianModules)"],
    "parallel.sandbox": ["front/parallel", "Parallel's Sandbox (was the global MeridianSandbox)"],
    "parallel.diag": ["front/parallel", "Parallel's diagnosis (was the global MeridianDiag)"],
    "parallel.debug": ["front/parallel", "Parallel's debugger (was the global MeridianDebug)"],
    "parallel.forge": ["front/parallel", "Parallel's Forge (was the global MeridianForge)"],
    "parallel.repair": ["front/parallel", "Parallel's repair (was the global MeridianRepair)"],
    "parallel.repro": ["front/parallel", "Parallel's reproduction (was the global MeridianRepro)"],
    "parallel.reproTrain": ["front/parallel", "Parallel's reproduction training (was the global MeridianReproTrain)"],
    "parallel.jobOpen": ["front/parallel", "open a Parallel job (was the global jobOpen)"],
    "parallel.jobPoll": ["front/parallel", "poll a Parallel job (was the global jobPoll)"],
    "parallel.jobCancel": ["front/parallel", "cancel a Parallel job (was the global jobCancel)"]
  };
  var got = {}, before = {};
  function known(cap) { if (!Object.prototype.hasOwnProperty.call(CAPS, cap)) throw new Error("MeridianPage: " + cap + " is not in CAPS"); }
  W.MeridianPage = Object.freeze({
    CAPS: CAPS,
    provide: function (cap, getter) { known(cap); if (typeof getter !== "function") throw new Error("MeridianPage.provide(" + cap + "): a getter"); got[cap] = getter; },
    need: function (cap) { known(cap); var g = got[cap]; return g ? g() : undefined; },
    has: function (cap) { known(cap); return !!got[cap]; },
    stub: function (cap, value) { known(cap); if (!Object.prototype.hasOwnProperty.call(before, cap)) before[cap] = got[cap]; got[cap] = function () { return value; }; },
    unstub: function (cap) { known(cap); if (!Object.prototype.hasOwnProperty.call(before, cap)) return; if (before[cap]) got[cap] = before[cap]; else delete got[cap]; delete before[cap]; }
  });
})(typeof window !== "undefined" ? window : globalThis);
