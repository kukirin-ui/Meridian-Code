/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

function seatCards(){
  const current = activeSeat();
  return (cfg.seats||[]).map(function(s){
    const here = current && s.id===current.id, online = s.mode!=="local";
    const head = '<div class="x-cardh"><b>'+esc(s.name)+(here?' · chosen':'')+'</b><label class="x-mini">In <input type="checkbox" data-stay="'+esc(s.id)+'"'+(s.stay?" checked":"")+'></label></div>';
    if(here) return '<div class="x-card on" data-seat-card="'+esc(s.id)+'">'+head+'<p class="x-muted">'+esc(online ? (s.provider||cfg.provider)+" · "+(s.model||provModel(s.provider||cfg.provider)) : "Local models")+'</p></div>';
    return '<div class="x-card" data-seat-card="'+esc(s.id)+'">'+head
      + '<div class="x-seg"><button type="button" data-smode="online" data-sid="'+esc(s.id)+'" class="'+(online?"on":"")+'">Online</button><button type="button" data-smode="local" data-sid="'+esc(s.id)+'" class="'+(online?"":"on")+'">Local</button></div>'
      + (online ? seatProvSelect(s)+'<input data-smodel="'+esc(s.id)+'" value="'+esc(s.model||"")+'" placeholder="model id" autocapitalize="off">' : '<p class="x-muted">Answers with your local models.</p>')
      + '</div>';
  }).join("");
}
/* 3.0.30 the owner's decision: online models are switched off for now (local models only). Chat's own turns (startTurn), the
   teacher (teacherAsk) and the Online choice stop here; the other apps are stopped in Chat's CloudGate with the same words
   (CloudGate.ONLINE_OFF). The provider settings and keys stay as they are, so switching it back on is this one line.
   Test pages only: K.app("chat", { window: { __mf: { onlineOn: true } } }) (tools/check/testkit.js; window.__mf, which no app has) sets onlineOn, so the online features keep their tests
   while they are off; a page started without it keeps the switch off. */
const ONLINE_OFF = window.__mf && window.__mf.onlineOn ? "" : "Online models are switched off in Meridian for now (local models only).";
// Online providers, all through the OpenAI-compatible chat API. Checked on the providers' official pages on 15.11.2026.
// The phone side holds the same base URLs (d0.smali); the page only sends the id.
const PROV_CHECKED = "Checked 15.11.2026";
const PROVIDERS = [
  {id:"groq", band:"Free", name:"Groq", base:"https://api.groq.com/openai/v1", model:"openai/gpt-oss-120b", key:"https://console.groq.com/keys", limits:"https://console.groq.com/docs/rate-limits",
   note:"Free plan, no card. openai/gpt-oss-120b and qwen/qwen3.8-27b: 30 requests a minute, 1,000 a day, 8K tokens a minute and 200K a day, counted per organization; your own limits are on the Limits page of your console. Tools work, parallel tool calls do not. Groq says it keeps no prompts by default."},
  {id:"openrouter", band:"Free", name:"OpenRouter", base:"https://openrouter.ai/api/v1", model:"openai/gpt-oss-120b:free", key:"https://openrouter.ai/settings/keys", limits:"https://openrouter.ai/docs/api-reference/limits",
   note:"Only models ending in :free are free: 20 requests a minute and 50 a day, or 1,000 a day once you have bought 10 USD of credits in total. Training depends on the provider behind each model. A model without :free bills you."},
  {id:"mistral", band:"Free", name:"Mistral", base:"https://api.mistral.ai/v1", model:"mistral-small-2603", key:"https://console.mistral.ai", limits:"https://help.mistral.ai/en/articles/698531-why-am-i-hitting-api-rate-limits-and-how-do-i-increase-them",
   note:"Free mode, no card. Low limits per model, shown in Admin Console, Limits. Mistral's help page says requests on the free plan may be used to train its models; you can opt out in Admin Console, Privacy."},
  {id:"cerebras", band:"Trial, needs a card", name:"Cerebras", base:"https://api.cerebras.ai/v1", model:"gpt-oss-120b", key:"https://cloud.cerebras.ai", limits:"https://inference-docs.cerebras.ai/support/rate-limits",
   note:"Trial only, not free for good. Needs a card: a one-time 5 USD credit after you add a payment method, expiring 30 days later. Trial limits per model: 5 requests a minute and 1M tokens a day (gpt-oss-120b, qwen-3.8-27b). The trial context is smaller than the paid one."},
  {id:"nvidia", band:"Prototyping only", name:"NVIDIA NIM", base:"https://integrate.api.nvidia.com/v1", model:"nvidia/nemotron-3-super-120b-a12b", key:"https://build.nvidia.com/settings", limits:"https://forums.developer.nvidia.com/t/nvidia-nim-faq/300317",
   note:"Prototyping and testing only, not for production. No card. Limits are shown only in your build.nvidia.com account; NVIDIA staff on its forum describe the free limit as 40 requests a minute, not raised for free accounts. OpenRouter lists NVIDIA as a provider that may train on data. Tool calling is not verified here."},
  {id:"openai", band:"Paid", name:"OpenAI", base:"https://api.openai.com/v1", model:"gpt-6-luna", key:"https://platform.openai.com/api-keys", limits:"https://developers.openai.com/api/docs/pricing",
   note:"Paid, no free tier for text models. gpt-6-luna: 0.10 USD per million tokens in, 0.50 out. The address is api.openai.com, not openai.com or chatgpt.com."},
  {id:"xai", band:"Paid", name:"Grok (xAI)", base:"https://api.x.ai/v1", model:"grok-4.3", key:"https://console.x.ai", limits:"https://docs.x.ai/developers/rate-limits",
   note:"Paid: load credits in the xAI Console before the first request. grok-4.3: 1.25 USD per million tokens in, 2.50 out, 1M-token context; prompts of 200K tokens or more cost more. The address is api.x.ai, not grok.com or x.com. xAI (Grok) is not Groq."},
  {id:"custom", band:"Other", name:"Custom", base:"", model:"", key:"", limits:"",
   note:"Any https address that speaks the OpenAI chat API. Write the address, the model and the key yourself."}
];
let keyPresent = false;

function provId(id){ return RETIRED_PROV[id] || id; }
function provById(id){ id = provId(id); return PROVIDERS.find(p=>p.id===id) || PROVIDERS[0]; }
function provModel(id){ const m=(cfg.models||{})[id]; return m || provById(id).model || ""; }
function provSelect(){
  const bands=[]; PROVIDERS.forEach(p=>{ if(bands.indexOf(p.band)<0) bands.push(p.band); });
  return '<select id="cfg-prov" aria-label="Online provider">'+bands.map(b=>'<optgroup label="'+esc(b)+'">'+PROVIDERS.filter(p=>p.band===b).map(p=>'<option value="'+p.id+'"'+(p.id===cfg.provider?' selected':'')+'>'+esc(p.name)+'</option>').join("")+'</optgroup>').join("")+'</select>';
}
function provInfo(id){
  const p=provById(id);
  let h='<p class="x-muted">'+esc(p.note)+'</p>';
  if(p.base) h+='<p class="x-muted x-path">Address: '+esc(p.base)+'</p>';
  const btns=(p.key?'<button type="button" class="x-btn ghost" data-link="'+esc(p.key)+'">Get a key</button>':'')+(p.limits?'<button type="button" class="x-btn ghost" data-link="'+esc(p.limits)+'">Official limits</button>':'');
  if(btns) h+='<div class="x-btns">'+btns+'</div>';
  if(p.id!=="custom") h+='<p class="x-muted">'+esc(PROV_CHECKED)+'. Limits change; the official page is the source.</p>';
  return h;
}
function wireProvLinks(root){ (root||document).querySelectorAll("[data-link]").forEach(b=> b.onclick=()=>{ try{ MeridianPhone.open(b.getAttribute("data-link")); }catch(e){} }); }

function normalizeSeat(s){
  s = s || {};
  const mode = s.mode==="local" || s.mode==="online" ? s.mode : (cfg.mode||"online");
  const provider = provId(s.provider || cfg.provider || "groq");
  let model = typeof s.model==="string" ? s.model : "";
  if(s.mode!=="local" && s.mode!=="online"){
    model = mode==="local" ? "" : ((cfg.models&&cfg.models[provider]) || provById(provider).model || cfg.model || "");
  }
  return { id:s.id || uid(), name:String(s.name||"Seat").slice(0,32), stay:!!s.stay, mode:mode, provider:provider, model:model };
}

/* 3.0.00: Chat is the family's one home for API platforms. The online seat (the active seat when it is online, else the first
   online one) is told to Chat's CloudGate, so Parallel and NullCloud ask through Chat: they get answers, never a key. */
function familySeat(c){
  const ss = c.seats || [], a = ss.find(x => x.id === c.activeSeat);
  const on = a && a.mode !== "local" && a.provider ? a : ss.find(x => x.mode !== "local" && x.provider);
  const p = provById(on ? on.provider : c.provider), m = (on && on.model) || (c.models || {})[p.id] || p.model;
  return { provider: p.id, name: p.name, base: p.id === "custom" ? String(c.baseUrl || "") : p.base, model: m, vpnOnly: !!c.vpnOnly };
}
function publishSeat(c){ try{ if(window.MeridianCloud) MeridianCloud.setSeat(JSON.stringify(familySeat(c))); }catch(e){} }
chatOn("cfg", publishSeat);   /* each save of the online seats tells the family (Chat's CloudGate) which one is active */
function hasKey(p){ try{ return !!(window.MeridianPhone && MeridianPhone.hasProviderKey && MeridianPhone.hasProviderKey(p)); }catch(e){ return false; } }

function refreshKeyFlag(){
  const who = activeSeat();
  const provider = (who && who.mode!=="local" && who.provider) || cfg.provider || "openrouter";
  try{ keyPresent = !!(window.MeridianPhone && (MeridianPhone.hasProviderKey ? MeridianPhone.hasProviderKey(provider) : MeridianPhone.hasApiKey())); }
  catch(e){ keyPresent = false; }
}
function seatProvSelect(seat){
  const bands=[]; PROVIDERS.forEach(function(p){ if(bands.indexOf(p.band)<0) bands.push(p.band); });
  return '<select data-sprov="'+esc(seat.id)+'" aria-label="Provider for '+esc(seat.name)+'">'+bands.map(function(b){
    return '<optgroup label="'+esc(b)+'">'+PROVIDERS.filter(function(p){ return p.band===b; }).map(function(p){
      return '<option value="'+p.id+'"'+(p.id===seat.provider?' selected':'')+'>'+esc(p.name)+'</option>';
    }).join("")+'</optgroup>';
  }).join("")+'</select>';
}
function keyLine() { return (keyPresent ? "Key for this provider is on this phone (encrypted)." : "No key saved for this provider yet.") + " Each provider has its own key."; }

/* Online (BYOK): every field is kept when it changes; a pasted key is saved with Save */
function saveOnline(withKey){
  const val=function(id){ const el=document.getElementById(id); return el ? el.value.trim() : null; };
  const chk=function(id){ const el=document.getElementById(id); return el ? el.checked : null; };
  if(val("cfg-model")!=null) cfg.model=val("cfg-model")||provById(cfg.provider).model||cfg.model;
  if(val("cfg-modellist") && cfg.provider==="openrouter") cfg.model=val("cfg-modellist");
  if(val("cfg-url")!=null) cfg.baseUrl=val("cfg-url");
  if(val("cfg-cap")!=null) cfg.maxUsdPerTurn=Math.max(0, Number(val("cfg-cap"))||0);
  if(val("cfg-quality")) cfg.quality=val("cfg-quality");
  if(val("cfg-budget")!=null) cfg.stepBudget=Math.max(4, Math.min(24, Number(val("cfg-budget"))||16));
  if(chk("cfg-icm")!=null) cfg.icm=chk("cfg-icm");
  if(chk("cfg-vpn")!=null) cfg.vpnOnly=chk("cfg-vpn");
  cfg.models[cfg.provider]=cfg.model;
  const chosen=activeSeat();
  if(chosen && chosen.mode!=="local"){ chosen.provider=cfg.provider; chosen.model=cfg.model; }
  saveCfg(cfg);
  savePrefs(prefs);   // pushes the shared VPN-only setting too
  if(!withKey) return;
  const pasted=val("cfg-key")||"";
  if(pasted){
    let r=""; try{ r=String((MeridianPhone.saveProviderKey ? MeridianPhone.saveProviderKey(cfg.provider, pasted) : MeridianPhone.saveApiKey(pasted))||""); }catch(e){ r="failed"; }
    toast(r==="saved"?"Key saved (encrypted)":"Key not saved: "+r);
  } else toast("Saved");
  refreshKeyFlag(); paint();
}
function onlineBody() {
  refreshKeyFlag();
  const p = provById(cfg.provider);
  let vpn = false; try { vpn = !!(MeridianPhone.vpnActive && MeridianPhone.vpnActive()); } catch (e) {}
  const opt = function (v, label, cur) { return '<option value="' + v + '"' + (String(cur) === v ? " selected" : "") + '>' + label + '</option>'; };
  const tog = function (id, title, sub, on) { return '<label class="x-toggle"><span><b>' + title + '</b><small>' + sub + '</small></span><input type="checkbox" id="' + id + '"' + (on ? " checked" : "") + '></label>'; };
  return tog("xonlineon", "Answer online", X.choice === "online" ? "On. Messages go to the provider below." : "Off. Nothing is sent online until you switch this on.", X.choice === "online")
    + '<div class="x-card"><div class="x-cardh"><b>Provider</b><span>' + esc(p.band || "") + '</span></div>' + provSelect()
    + '<div id="provinfo">' + provInfo(cfg.provider) + '</div>'
    + '<div id="customurl"' + (cfg.provider === "custom" ? "" : " hidden") + '><label class="x-lbl">Base URL (OpenAI-compatible)</label><input id="cfg-url" placeholder="https://api.example.com/v1" value="' + esc(cfg.baseUrl || "") + '" autocapitalize="off"></div>'
    + '<label class="x-lbl">Model id</label><input id="cfg-model" value="' + esc(provModel(cfg.provider)) + '" placeholder="model id" autocapitalize="off">'
    + '<div id="ormodels"' + (cfg.provider === "openrouter" ? "" : " hidden") + '><div class="x-btns"><button type="button" class="x-btn ghost" id="loadmodels">Load OpenRouter models</button></div><select id="cfg-modellist" size="4"><option value="">(models appear here)</option></select></div>'
    + '<label class="x-lbl">API key</label><input id="cfg-key" type="password" autocomplete="off" placeholder="' + (keyPresent ? "Saved (encrypted). Paste to replace" : "Paste key, stored with Android Keystore") + '">'
    + '<p class="x-muted" id="keyline">' + keyLine() + '</p>'
    + '<div class="x-btns"><button type="button" class="x-btn" id="savecfg">Save</button></div></div>'
    + '<p class="x-sec2">Answers</p><div class="x-card">'
    + '<label class="x-lbl">Quality</label><select id="cfg-quality">' + opt("fast", "Fast", cfg.quality || "balanced") + opt("balanced", "Balanced", cfg.quality || "balanced") + opt("max", "Max (review)", cfg.quality || "balanced") + '</select>'
    + '<label class="x-lbl">Step budget (tool rounds)</label><input id="cfg-budget" inputmode="numeric" value="' + esc(String(cfg.stepBudget || 16)) + '">'
    + '<label class="x-lbl">Cost cap per answer (USD, 0 = off)</label><input id="cfg-cap" inputmode="decimal" value="' + esc(String(cfg.maxUsdPerTurn ?? 0.25)) + '">'
    + tog("cfg-icm", "ICM answers", "Inputs, Process, Outputs; unknowns labelled.", cfg.icm !== false) + '</div>'
    + '<p class="x-sec2">Privacy</p><div class="x-card">'
    + tog("cfg-vpn", "Block online without a VPN", vpn ? "A VPN is running now." : "No VPN is running now.", cfg.vpnOnly)
    + '<label class="x-lbl">Your VPN config</label><textarea id="vpn-conf" rows="3" placeholder="Paste a config. It is written to the Termux home as meridian-vpn.conf and not kept in Chat."></textarea>'
    + '<div class="x-btns"><button type="button" class="x-btn ghost" id="vpn-save">Save to Termux home</button><button type="button" class="x-btn ghost" id="vpn-settings">Android VPN settings</button></div></div>'
    + '<p class="x-sec2">Seats</p><p class="x-muted">The chosen seat answers first; each seat marked In answers after it, one call after another.</p>' + seatCards()
    + '<div class="x-addrow"><input id="seat-name" placeholder="Add a seat"><button type="button" class="x-btn" id="seat-add">Add</button></div>'
    + '<p class="x-muted">Keys never leave the phone except to the provider you pick.</p>';
}

/* ---------- models.online: an online seat's answer through the app's own agent (its tools, its steps, its cost limit) ----------
   { seat: { provider, model }, messages, quality, steps, onStart(id) }, or local: true with base, for a model on this phone while Core
   takes no work. An online model is the internet: the owner's switches decide (Settings › Internet, Core's master switch).
   -> { ok, content, tokens, message, stopped } */
MeridianEngines.answer("models", "online", function (i, ctx) {
  const st = i.seat || {}, no = function (why) { return { verdict: "failed", ok: false, message: why }; };
  if (!i.local) {
    if (ONLINE_OFF) return no(ONLINE_OFF);
    const off = window.MeridianOffline ? MeridianOffline(st.provider === "custom" && i.base ? i.base : "https://api.invalid/") : ""; if (off) return no(off);
  }
  const req = { mode: st.mode || "online", provider: st.provider, baseUrl: i.base || "", model: st.mode === "local" ? "" : st.model || provModel(st.provider), vpnOnly: !!cfg.vpnOnly,
    maxUsdPerTurn: Number(cfg.maxUsdPerTurn) || 0, quality: i.quality || cfg.quality || "balanced", stepBudget: i.steps || Number(cfg.stepBudget) || 16, messages: i.messages };
  let id; try { id = String(MeridianPhone.agentStart(JSON.stringify(req))); } catch (e) { return no("Agent bridge unavailable"); }
  if (i.onStart) i.onStart(id);
  return new Promise(function (resolve) {
    const end = function (res) {
      if (!pending[id] && !res) return;
      clearTimeout(timer); delete pending[id];
      resolve(Object.assign({ verdict: res && res.ok ? "answered" : "failed" }, res || no("No answer came.")));
    };
    const drop = function (why) { try { MeridianPhone.agentCancel(id); } catch (e) {} end(no(why)); };
    const timer = setTimeout(function () { drop("Agent request timed out."); }, Math.min(900000, Math.max(1, ctx.left() * 1000 - 200)));
    pending[id] = { resolve: end, timer: timer };
    if (ctx.signal) ctx.signal.addEventListener("abort", function () { if (pending[id]) drop("Stopped by you."); });
  });
});
