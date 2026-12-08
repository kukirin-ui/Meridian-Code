/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */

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
