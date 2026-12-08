/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

function installed(pkg){ try{ return !!(MeridianPhone.appInstalled && MeridianPhone.appInstalled(pkg)); }catch(e){ return false; } }
function openPkg(pkg){ try{ if(MeridianPhone.openApp){ MeridianPhone.openApp(pkg); return; } }catch(e){} toast("Install that Meridian app to open it."); }
