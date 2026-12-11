/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* 2.3.2: Core commands run off the page thread (window.MeridianAsync); the page never waits for a shell command. */
const __ca = {};
 let __caN = 0;
/* ---------- Termux connect, same flow as Gaming and Parallel ---------- */
const BOND = "mkdir -p ~/.termux && grep -q '^allow-external-apps' ~/.termux/termux.properties 2>/dev/null && sed -i 's/^allow-external-apps.*/allow-external-apps=true/' ~/.termux/termux.properties || echo 'allow-external-apps=true' >> ~/.termux/termux.properties; termux-reload-settings";
let brainLast = "";

function coreAsync(kind, script, cb) {
  if (!window.MeridianAsync) return false;
  const id = "c" + (++__caN); __ca[id] = cb || function () { };
  try { MeridianAsync[kind](id, String(script || "")); return true; } catch (e) { delete __ca[id]; return false; }
}
function coreUpNow() { try { if (window.MeridianAsync) return Number(MeridianAsync.state()) === 1; return !!window.MeridianElevate && MeridianElevate.state() === 1; } catch (e) { return false; } }
function linkLine() {
  let id = ""; try { id = String(MeridianPhone.appId() || ""); } catch (e) {}
  if (!/^[A-Za-z0-9_.]+$/.test(id)) id = "com.meridian.chat";
  return BOND + "; am start -n " + id + "/com.meridian.shell.MainActivity --ez meridian_linked true >/dev/null 2>&1";
}

/* ---------- v22: Chat is the family's brain ----------
   Chat runs ONE local model (llama-server on 127.0.0.1:8080) and shares it with the family
   through content://com.meridian.chat.brain. NullCloud then loads no model of its own. */
function brainState() {
  const B = window.MeridianBrain; if (!B) return null;
  let o = { v: 1, url: "", name: "", file: "", mmproj: "", ctx: 8192, mesh: false, at: Date.now() };
  if (X.mesh && X.mesh.on) {
    const ms = meshModels().filter(modelOn);
    /* 2.6.7: a fixer on port 8080 (Tweaks › Ports) is the model 8080 is for; without one, as before */
    const fx = pipeModel(pipeState().fixer);
    const m = fx || ms.find(function (x) { return x.id === X.mesh.lock; }) || ms.find(function (x) { return x.id === X.mesh.loaded; }) || ms[0];
    o.mesh = true; o.url = "http://127.0.0.1:" + MAIN_PORT + "/v1";
    if (m) { o.name = m.name; o.file = meshPath(m.file); o.mmproj = ""; }   /* 3.0.30: no projector is loaded */
    /* The model NullCloud should use for reading pages (level 3 or the strongest there is). Until 2.6.6 this was "reader";
       2.6.7 gives that name to the pipeline's reader server, so NullCloud reads "reading" (and still the old shape). */
    const byLevel = ms.slice().sort(function (x, y) { return meshLevel(x) - meshLevel(y); });
    const rd = byLevel.find(function (x) { return meshLevel(x) >= 3; }) || byLevel[byLevel.length - 1];
    if (rd) o.reading = { name: rd.name, file: meshPath(rd.file), mmproj: "", level: meshLevel(rd) };
    /* the fix ladder's helper (8081) and judge (8082): published whenever picked; Core starts one that is not running.
       think: its own Thinking setting, so Parallel lets it think before it answers */
    const ps = pipeState();
    ROLE_KEYS.forEach(function (r) { const m = roleModel(r); if (m) o[r] = { url: "http://127.0.0.1:" + ROLES[r].port + "/v1", name: m.name, ctx: (ps.up[r] === m.id && ps.nctx[r]) || meshTuneFor(m).ctx, up: ps.up[r] === m.id, think: !!meshTuneFor(m).think }; });
    o.tune = meshTune();
    o.framework = fwState();   /* 3.0.37 the owner's keep and idle per port: Core starts and keeps ports by it */
  } else if (/^http:\/\/(127\.0\.0\.1|localhost):\d+/.test(cfg.baseUrl || "")) {
    o.url = String(cfg.baseUrl).replace(/\/+$/, ""); if (!/\/v1$/.test(o.url)) o.url += "/v1"; o.name = "Local model";
  }
  return o;
}
function brainSync() {
  const o = brainState(); if (!o) return;
  const s = JSON.stringify(Object.assign({}, o, { at: 0 }));
  if (s === brainLast) return;
  brainLast = s;
  try { MeridianBrain.put(JSON.stringify(o)); } catch (e) {}
  try { if (window.MeridianBus) MeridianBus.publish("prm.engine", o); } catch (e) {}   /* the prm.engine port (docs/ports.json): Chat owns the engine, NullCloud uses it */
}
/* the engine's parts say when its state changed (chatFire("engine")); Core and NullCloud hear it from here */
chatOn("engine", brainSync);
