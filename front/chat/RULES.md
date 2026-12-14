# Chat: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. Chat's page starts without an error  
   Checked by: tools/check/pageload.js --check chat (tools/check/check.py)
2. Chat's Java and page build into Chat's APK  
   Checked by: CI: the chat job
3. Share → Meridian Chat puts shared text in the message box and copies shared files into Chat's own storage as
   attachments (at most 10, each up to 10 MB, no network, nothing kept of the other app's file); nothing is sent until
   the owner taps Send. Share → Ask Aurora gives the text to Aurora, or to the message box when she is off.  
   Checked by: node tools/check/test_stations.js front/chat (sharetest.js)
4. Export (a chat's menu in the list) shares the chat as one Markdown file: the title, each of your messages as you saw it
   and each answer with who answered and when, and the names of attached files; the hidden context and tool output stay
   out.  
   Checked by: node tools/check/test_stations.js front/chat (exporttest.js)
5. An empty chat shows at most four starters, each only when it works on this phone now: Explain this photo (a model
   answers and the picker is there), Fix my code (Parallel is installed: it opens at the Fixer), How is my battery? (a
   model answers and Termux:API is installed), Show me around (Aurora is on). A tap fills the message box or opens the
   place; nothing is sent by itself.  
   Checked by: node tools/check/test_stations.js front/chat (starterstest.js)
6. Small buttons (Chat's header and composer, the family header, Aurora's orb, Speak, Send and window header,
   Core's EZ/ADV switch) have a touch area of at least 48 x 48 dp; at Android's large font sizes the empty chat's tiles stay on screen.  
   Checked by: node tools/check/test_stations.js front/chat (a11ytest.js)
7. Under each model answer: llama-server's own writing speed (timings.predicted_per_second) and "offline" when the phone
   answered, only "online" for a cloud model; nothing estimated. Under the title "Works without internet" shows only when
   the phone has no internet (or Meridian is kept offline) and the phone's own model is up.  
   Checked by: node tools/check/test_stations.js front/chat (speedtest.js)
8. The empty chat shows three drawers on the left, one under another from the top: Start, Status and This morning. One is
   open at a time and Chat remembers which; each head is 48 dp at any pinch zoom. This morning lists the Morning Radar's top
   news (NullCloud collects them, meridian-pulse.js ranks them); a tap puts the news in the message box and sends nothing;
   with no news it says so and Collect now opens NullCloud, which collects them at once (meridian://open/radar).  
   Checked by: node tools/check/test_stations.js front/chat (shelvestest.js)
