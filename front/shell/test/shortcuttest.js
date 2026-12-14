/* App shortcuts (long-press an app's icon) and the screen they open: front/shell meridian-open.js and Opener.java,
   each app's res/xml/shortcuts.xml, and the screens Chat, Parallel and Core hand in.
   node tools/check/test_stations.js front/shell */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const root = path.join(__dirname, "..", "..", "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const tick = () => new Promise((r) => setTimeout(r, 20));
(async function () {
  /* the shared part alone */
  const box = { setTimeout };
  box.window = box; vm.createContext(box);
  vm.runInContext(read("front/shell/web/meridian-open.js"), box);
  let waiting = "coder"; const ran = [];
  box.MeridianOpen = { take: () => { const w = waiting; waiting = ""; return w; } };
  box.MeridianShortcut.ready({ coder: () => ran.push("coder"), media: () => ran.push("media") });
  await tick();
  ok(ran.join() === "coder", "a shortcut that started the app opens its screen once the page has started", ran.join());
  waiting = "media"; box.meridianOpen(); box.meridianOpen();
  ok(ran.join() === "coder,media", "one that reaches an open app opens at once, and only once", ran.join());
  waiting = "nothing"; box.meridianOpen();
  ok(ran.join() === "coder,media" && waiting === "", "a name the app does not have is taken and ignored");
  delete box.MeridianOpen; box.meridianOpen();
  ok(true, "without Android's side (a browser) nothing happens and nothing throws");

  /* each app: its shortcuts, its manifest, the screen each opens */
  const apps = { chat: ["newchat", "aurora"], parallel: ["coder", "fixer", "media"], core: ["health", "aurora"] };
  /* the screens each page hands in: its shortcuts, and "aurora" in every app that carries her window (AuroraOpen) */
  const screens = { chat: ["newchat", "aurora"], parallel: ["coder", "fixer", "media", "aurora"], core: ["health", "aurora"], gaming: ["aurora"], nullcloud: ["aurora", "radar"] };   /* radar: Chat's "This morning" drawer (meridian://open/radar) */
  for (const name of Object.keys(apps)) {
    const xml = read("front/" + name + "/src/android/res/xml/shortcuts.xml");
    const ids = [...xml.matchAll(/android:shortcutId="([a-z]+)"/g)].map((m) => m[1]);
    ok(ids.join() === apps[name].join(), name + ": its icon has the shortcuts " + apps[name].join(", "), ids.join());
    ok(ids.every((i) => xml.includes('android:data="meridian://open/' + i + '"') && fs.existsSync(path.join(root, "front", name, "src/android/res/drawable/ic_shortcut_" + i + ".xml"))),
      name + ": each opens meridian://open/<its id> and has its icon");
    const strings = read("front/" + name + "/src/android/res/values/strings.xml");
    ok(ids.every((i) => strings.includes('name="shortcut_' + i + '"') && strings.includes('name="shortcut_' + i + '_long"')), name + ": each has its labels");
    ok(/category\.LAUNCHER"\/>\s*<\/intent-filter>\s*<meta-data android:name="android\.app\.shortcuts" android:resource="@xml\/shortcuts"\/>/.test(read("front/" + name + "/src/android/AndroidManifest.xml")),
      name + ": the launcher screen points Android to the shortcuts");
    const a = K.app(name);
    a.ctx.setTimeout = setTimeout; a.run("MeridianShortcut.ready()"); await tick();   /* the stand-in page's own timers never run */
    ok(JSON.stringify(a.run("MeridianShortcut.names()")) === JSON.stringify(screens[name]), name + "'s page hands in a screen for every shortcut", JSON.stringify(a.run("MeridianShortcut.names()")));
  }
  for (const name of ["gaming", "nullcloud"]) {
    const a = K.app(name);
    ok(JSON.stringify(a.run("MeridianShortcut.names()")) === JSON.stringify(screens[name]), name + "'s page opens Aurora's window when Core sends her there");
  }
  for (const name of ["chat", "parallel", "gaming", "nullcloud"]) {
    const a = K.app(name);
    a.ctx.setTimeout = setTimeout; a.run("MeridianShortcut.ready()"); await tick();
    a.run("window.__au = 0; window.MeridianAurora = window.MeridianAurora || {}; MeridianAurora.open = function () { window.__au++; }; window.MeridianOpen = { take: function () { window.MeridianOpen.take = function () { return ''; }; return 'aurora'; } }; meridianOpen()");
    ok(a.run("window.__au") === 1, name + ": meridian://open/aurora opens Aurora's window");
  }

  /* Core's Aurora shortcut and tile: her window where she lives */
  const ao = read("front/core/src/android/java/com/meridian/core/AuroraOpen.java"), tile = read("front/core/src/android/java/com/meridian/core/AuroraTile.java");
  const cm = read("front/core/src/android/AndroidManifest.xml");
  ok(/HOSTS = \{ "com\.meridian\.chat", "com\.meridian\.parallel", "com\.meridian\.shell\.gaming", "com\.meridian\.nullcloud" \}/.test(ao) && /setClassName\(pkg, "com\.meridian\.shell\.MainActivity"\)/.test(ao) && /setClass\(this, CoreActivity\.class\)/.test(ao),
    "AuroraOpen sends her to Chat, then Parallel, Gaming, NullCloud, else Core's Aurora page");
  ok(/android:targetClass="com\.meridian\.core\.AuroraOpen" android:data="meridian:\/\/open\/aurora"/.test(read("front/core/src/android/res/xml/shortcuts.xml")), "Core's Aurora shortcut goes through AuroraOpen");
  ok(/android:name="com\.meridian\.core\.AuroraTile"[\s\S]{0,200}android:icon="@drawable\/ic_tile_aurora"[\s\S]{0,120}android:permission="android\.permission\.BIND_QUICK_SETTINGS_TILE"[\s\S]{0,120}quicksettings\.action\.QS_TILE/.test(cm)
    && /android:name="com\.meridian\.core\.AuroraOpen"\s+android:exported="true"[\s\S]{0,300}Theme\.Translucent\.NoTitleBar/.test(cm), "the Aurora tile is in Quick Settings, and AuroraOpen is a see-through screen");
  ok(/SDK_INT >= 34\)\s+startActivityAndCollapse\(PendingIntent\.getActivity\(this, 0, i, PendingIntent\.FLAG_IMMUTABLE/.test(tile) && /isLocked\(\)\) unlockAndRun\(go\)/.test(tile) && /new Intent\(this, AuroraOpen\.class\)/.test(tile),
    "a tap on the tile opens AuroraOpen (Android 14+: through a PendingIntent; locked: after unlocking)");
  const p = K.app("parallel");
  p.ctx.setTimeout = setTimeout; p.run("MeridianShortcut.ready()"); await tick();
  for (const [id, view] of [["coder", "coder"], ["fixer", "diagnose"], ["media", "media"]]) {
    p.run("window.MeridianOpen = { take: function () { var w = '" + id + "'; window.MeridianOpen.take = function () { return ''; }; return w; } }; meridianOpen()");
    ok(p.run("view") === view, "Parallel: " + id + " opens its screen", p.run("view"));
  }
  const c = K.app("chat");
  c.ctx.setTimeout = setTimeout; c.run("MeridianShortcut.ready()"); await tick();
  const before = c.run("chats.length");
  c.run("window.MeridianOpen = { take: function () { window.MeridianOpen.take = function () { return ''; }; return 'newchat'; } }; chats[0] && chats[0].messages && chats[0].messages.push({ r: 'user', t: 'x' }); view = { name: 'room', id: chats[0] ? chats[0].id : '' }; meridianOpen()");
  ok(c.run("chats.length") === before + 1 && c.run("view.name") === "room" && c.run("chats[0].title") === "New chat", "Chat: New chat starts a new chat", c.run("chats.length") + " " + before);
  const o = K.app("core");
  o.ctx.setTimeout = setTimeout; o.run("MeridianShortcut.ready()"); await tick();
  o.run("window.__shown = []; var __cv = window.coreView; window.coreView = function (v) { window.__shown.push(v); return __cv(v); }; window.MeridianOpen = { take: function () { window.MeridianOpen.take = function () { return ''; }; return 'health'; } }; meridianOpen()");
  ok(o.run("window.__shown.join()") === "health", "Core: Health opens the Health page", o.run("window.__shown.join()"));

  const j = read("front/shell/src/android/java/meridian/front/shell/Opener.java");
  ok(/PREFIX = "meridian:\/\/open\/"/.test(j) && /\[a-z\]\[a-z0-9-\]\{0,31\}/.test(j) && /i\.setData\(null\)/.test(j), "Opener takes only meridian://open/<a short word>, and each one once");
  ok(/opener\.from\(getIntent\(\)\)/.test(read("front/shell/src/android/java/com/meridian/shell/MainActivity.java")) && /opener\.from\(i\)/.test(read("front/shell/src/android/java/com/meridian/shell/MainActivity.java"))
    && /opener\.from\(getIntent\(\)\)/.test(read("front/core/src/android/java/com/meridian/core/CoreActivity.java")) && /onNewIntent[\s\S]{0,120}opener\.from\(i\)/.test(read("front/core/src/android/java/com/meridian/core/CoreActivity.java")),
    "the shell's screen and Core's take a shortcut at start and while open");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
