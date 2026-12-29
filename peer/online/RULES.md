# Online: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. Closed until the owner switches it on in Core; it shuts by itself when his hours are over, the tunnel ends, or the internet is switched off for Meridian, and every access ends with it. Nothing of a sign-in is written to storage.  
   Checked by: gradle :peer:online:test (GateServerTest)
2. Nobody gets in without the owner's Allow; the number on the sign-in page and on the phone is the same. Who may come in is decided in one place, native/gate.  
   Checked by: cargo test -p gate (tests/flow.rs), GateServerTest
3. Only a tool marked as reading runs by itself. Any other waits for the owner, who sees everything the agent sent; no answer is no. One Allow covers an hour of Meridian's own five apps, or ten minutes of one other app named in the question; installing, removing, a switch and a link are asked each time. A command is asked each time too, unless the owner gave commands half an hour with that button; one that deletes, installs, sends or reaches for keys asks even then.  
   Checked by: PhoneToolsTest, GateServerTest, front/parallel/test/enginepagetest.js
4. The tunnel's script speaks with a key that does not work from outside; when either end stops, the other does too.  
   Checked by: GateServerTest theScriptBringsTheAddressAndEndsWithTheGate; on the phone Self-Test core.gate (GateCheck)
5. Only Core asks aurora.tool for an agent outside; another app is refused.  
   Checked by: front/parallel/test/enginepagetest.js
6. An agent's touch lands only on the app it is for (the window with the focus is asked in the same script), and never while one of Meridian's own questions is open; what says yes in Meridian answers to the owner's finger only.  
   Checked by: ScriptsTest anAgentsTouchLandsOnlyOnTheAppItIsFor; bus/ports OwnFinger (on the phone)
7. Money, passwords, messages, mail, calls, health, Android's settings, its install and permission screens and Termux's screen are never looked at or touched; Core and Termux are never removed.  
   Checked by: PhoneToolsTest, ScriptsTest
