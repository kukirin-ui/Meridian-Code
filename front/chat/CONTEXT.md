# Chat (the page)

Chat's page, on the map: every web file it loads lives once, in the station it belongs to, and is put together into the
app's www/ from front/chat/web/assets.json.

- Kind: ui · after: the stations its files live in
- web/index.html: the old page; its one `<script src="chat.js">` is replaced by the moved pieces, in chat.load.json's order.
- web/chat-main.js: the page's state, data and start-up from the old chat.js (207 statements, their old order), loaded last.
- web/chat-front-chat.js: the old chat.js's page functions (rendering, rooms, sheets, settings, storage).
- web/chat.css, live-gadget.js, port-windows.js, phone-page.js: moved unchanged.

How the old chat.js (5,016 lines, 379 functions) was moved: tools/split_chatjs.js puts each top-level function, byte for
byte, into the station tools/chatjs_map.json names (<station>/web/chat-<area>-<station>.js, 37 stations); everything else
into chat-main.js. The other 50 scripts the page loads (apps/chat/web and shared/web) were placed whole, unchanged, by
tools/place_web.py (tools/web_map.json): each lives in one station, for every app that loads it.

Proofs (run them after any change):
- node tools/split_chatjs.js <clean-meridian> --check: the pieces hold every statement of chat.js exactly once, unchanged.
- node tools/check_chatjs_load.js <clean-meridian>: the old file and the pieces, loaded the same way, leave the same 447
  global functions and the start-up runs through in both.
- python3 tools/place_web.py --old <clean-meridian> --check; python3 tools/assemble_chat.py <dir> --compare <clean-meridian>:
  every one of the 51 files the old page loads is the same, byte for byte.

Not moved yet: the old build's assembler (tools/assemble.py: the page's script allow-list by SHA-256, meridian-start.js,
images), Chat's Android shell (smali) and its build workflow.
