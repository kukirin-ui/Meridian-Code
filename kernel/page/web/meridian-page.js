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

   It is also how a part reaches one that an app may not load at all (the Sandbox, Diagnose: only Parallel has them).

   CAPS: cap -> [the station that hands it in ("app" = each app's own page: front/<app>, or front/chat-kit for Chat's
   shared state), what it is]. tools/check/jsgraph.js reads every provide/need with a literal name; tools/check/jsdeps.py fails on a
   name that is not in CAPS, on a provide from another station than CAPS says, and on a need nobody provides in any app.
   Loaded first in every app. */
(function (W) {
  "use strict";
  if (W.MeridianPage) return;
  var CAPS = {
    "adapters": ["engine/adapter-manager", "LoRA adapter slots (was the global MeridianAdapters)"],
    "agent.turnState": ["agent/turn", "read-only state of the active Chat turn (owner stop intent)"],
    "app.applyChrome": ["app", "apply the window chrome (Chat) (was the global applyChrome)"],
    "app.applyPref": ["app", "apply one setting: applyPref(key) (was the global applyPref)"],
    "app.applySkin": ["app", "apply the app's skin (was the global applySkin)"],
    "app.back": ["app", "go one screen back (was the global navBack)"],
    "app.busy": ["app", "whether the app is working right now (was the global busy)"],
    "app.go": ["app", "open a screen: go(name) (was the global go)"],
    "app.live": ["app", "the app's live readings (was the global live)"],
    "app.more": ["app", "the app's open 'more' panel (was the global more)"],
    "app.phone": ["app", "NullCloud's phone bridge (was the global Phone)"],
    "app.prefs": ["app", "the app's settings object (was the global prefs)"],
    "app.render": ["app", "draw the app's current screen again (was the global render)"],
    "app.settings": ["app", "open the app's settings (was the global mshellSettings)"],
    "app.state": ["app", "the app's state object (NullCloud) (was the global state)"],
    "app.still": ["app", "the app asked for no motion (was the global MFX_STILL)"],
    "app.toast": ["app", "show a short message: toast(text) (was the global toast)"],
    "app.view": ["app", "the app's current screen (was the global view)"],
    "autofeed": ["fixer/autofeed", "Auto feed (was the global MeridianAutoFeed)"],
    "bench.autotune": ["engine/bench-runner", "Auto-tweak (was the global MeridianAutoTune)"],
    "bench.modellab": ["engine/bench-runner", "Model Lab (was the global ModelLab)"],
    "bench.specVerdict": ["engine/bench-runner", "a speculative-decoding test's verdict as text (was the global specVerdict)"],
    "build.tweakspro": ["engine/build-manager", "Tweaks > Build (was the global TweaksPro)"],
    "catalog.moe": ["engine/model-catalog", "the MoE master (was the global MeridianMoE)"],
    "chat.live": ["front/chat", "the live window of a benchmark (was the global MeridianLive)"],
    "chat.phonefocus": ["front/chat", "quiet the phone before a model loads (was the global PhoneFocus)"],
    "chat.phonepage": ["front/chat", "Chat's Phone page (temperatures, heat guard) (was the global PhonePage)"],
    "chat.portwin": ["front/chat", "Chat's port windows (was the global MeridianPortWin)"],
    "chat.teacherItemSlots": ["front/chat", "the teacher's item slots (was the global teacherItemSlots)"],
    "chat.teacherReady": ["front/chat", "whether the teacher is ready (was the global teacherReady)"],
    "debug": ["fixer/trace-debug", "debugger (was the global MeridianDebug)"],
    "diag": ["fixer/flow", "diagnosis (was the global MeridianDiag)"],
    "fit.store": ["engine/fit", "the fits that ran (was the global fitStore)"],
    "hardware.cpuMask": ["hardware/cpu-clusters", "convert a CPU affinity mask into core ranges"],
    "hardware.gpuName": ["hardware/system", "the GPU renderer name reported by the Chat page"],
    "forge": ["fixer/code", "Forge (was the global MeridianForge)"],
    "lab.modules": ["lab/android", "the Android Lab's module versions (was the global MeridianModules)"],
    "learn.trainAll": ["library/learn-export", "what was learned, as training rows (was the global trainAll)"],
    "net.offline": ["phone/net-switch", "the internet switch (was the global MeridianOffline)"],
    "parallel.cloud": ["front/parallel", "Parallel's online model, through Chat (was the global FamilyCloud)"],
    "parallel.cmdHistory": ["front/parallel", "the Console's command history (was the global cmdHistory)"],
    "parallel.core": ["front/parallel", "whether Meridian Core runs Parallel's jobs (was the global pjCore)"],
    "parallel.doctorRun": ["front/parallel", "run the doctor on a command's result (was the global doctorRun)"],
    "parallel.fixerTab": ["front/parallel", "open the Fixer page on one of its tabs: fixerTab(\"fix\" | \"repro\" | \"recipes\")"],
    "parallel.goNav": ["front/parallel", "open one of Parallel's screens (was the global goNav)"],
    "parallel.jobCancel": ["front/parallel", "cancel a Parallel job (was the global jobCancel)"],
    "parallel.jobOpen": ["front/parallel", "open a Parallel job (was the global jobOpen)"],
    "parallel.jobPoll": ["front/parallel", "poll a Parallel job (was the global jobPoll)"],
    "parallel.mountEngine": ["front/parallel", "mount an engine's page in Parallel (was the global mountEngine)"],
    "parallel.pmDiagnose": ["front/parallel", "open Diagnose with a text (was the global pmDiagnose)"],
    "parallel.premium": ["front/parallel", "Parallel's premium features (was the global MeridianPremium)"],
    "parallel.setMore": ["front/parallel", "set Parallel's open tab: setMore(name)"],
    "repair": ["fixer/template-repair", "repair (was the global MeridianRepair)"],
    "repro": ["fixer/repro", "reproduction (was the global MeridianRepro)"],
    "repro.train": ["fixer/repro", "reproduction training (was the global MeridianReproTrain)"],
    "rescue.teacherItems": ["agent/rescue", "the teacher's items (was the global teacherItems)"],
    "residency.alone": ["engine/residency-manager", "free the other ports before a test (was the global fwAlone)"],
    "residency.syncSoon": ["engine/residency-manager", "sync the ports' residency soon (was the global fwSyncSoon)"],
    "router": ["engine/router", "the model router of the page (meridian-router.js) (was the global MeridianRouter)"],
    "sandbox": ["fixer/sandbox", "Sandbox (was the global MeridianSandbox)"],
    "knowledge.pack": ["library/pack", "Knowledge Pack search, card and semantic retrieval API"],
    "chat.state": ["front/chat-kit", "Chat page state and persistence for lower-level Chat tools"],
    "search.embedding": ["engine/search-index", "the embedding search (was the global MeridianEmbeddingSearch)"],
    "search.model": ["engine/search-index", "the search model (was the global MeridianSearchModel)"],
    "secrets": ["core/secrets", "the family's secrets (was the global MeridianSecrets)"],
    "shell.deck": ["front/shell", "the family's deck (was the global MeridianDeck)"],
    "shell.familyui": ["front/shell", "the family shell's UI (was the global MeridianFamilyUi)"],
    "shell.links": ["front/shell", "the family's links (was the global MeridianLinks)"],
    "shell.roster": ["front/shell", "which family apps are on this phone (was the global MeridianRoster)"],
    "shell.watch": ["front/shell", "the family's Termux window and status line (was the global MeridianWatch)"],
    "speed.predictor": ["engine/speed-predictor", "the speed predictor (was the global MeridianSpeed)"],
    "store.hfBody": ["engine/model-store", "the Hugging Face search page (was the global hfBody)"],
    "store.wireHf": ["engine/model-store", "wire the Hugging Face search page (was the global wireHf)"],
    "system.clock": ["hardware/system", "the phone's clock readings (was the global MClock)"],
    "taskkiller.stopApps": ["hardware/task-killer", "stop apps to free memory (was the global MeridianStopApps)"],
    "steps.sheet": ["front/steps", "the family's work steps: what an engine does, step by step, in one sheet"],
    "theme.gl": ["front/theme", "the living background (was the global MfxGL)"],
    "theme.sound": ["front/theme", "the family's sounds (was the global MfxSound)"]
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
