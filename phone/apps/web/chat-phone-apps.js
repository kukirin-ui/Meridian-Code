/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */

function installed(pkg){ try{ return !!(MeridianPhone.appInstalled && MeridianPhone.appInstalled(pkg)); }catch(e){ return false; } }
function openPkg(pkg){ try{ if(MeridianPhone.openApp){ MeridianPhone.openApp(pkg); return; } }catch(e){} toast("Install that Meridian app to open it."); }
