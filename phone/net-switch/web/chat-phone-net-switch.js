/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */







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
function vpnOk() { if (!cfg.vpnOnly) return true; try { return !!MeridianPhone.vpnActive(); } catch (e) { return false; } }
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
