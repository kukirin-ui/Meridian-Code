/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

function vpnOk() { if (!cfg.vpnOnly) return true; try { return !!MeridianPhone.vpnActive(); } catch (e) { return false; } }
