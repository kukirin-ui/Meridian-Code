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
function activeSeat(){
  return (cfg.seats||[]).find(function(s){ return s.id===cfg.activeSeat; }) || (cfg.seats||[])[0] || null;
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
