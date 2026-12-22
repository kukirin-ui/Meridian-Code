# Aurora: rules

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

1. Listening is never started or offered without the permission; not wanted stays off; the why says what is missing.  
   Checked by: gradle :voice:aurora:test (EarsKeepTest)
2. Numbers become words; only sentences meant for her are spoken; silence is no speech.  
   Checked by: gradle :voice:aurora:test (AuralisLogicTest numbersBecomeWords, whichSentencesAreForHer, pitchOnKnownTonesAndSilenceIsNoSpeech)
3. Learning applies only what the owner approves, and can go back.  
   Checked by: gradle :voice:aurora:test (AuralisLogicTest learningAppliesOnlyWhatYouApproveAndGoesBack)
8. Her master switch (Core › Aurora): off means no listening, no wake word, no voice, no learning and no button in any app; the microphone is released and nothing starts again after an update or a restart; reads stay allowed and what she learned is kept.  
   Checked by: gradle :voice:aurora:test (AuroraPowerTest); node tools/check/test_stations.js voice/aurora (aurorapowertest.js); node tools/check/test_stations.js front/core (uefitest.js)
9. Her window has a Turbo button: she asks Core whether Turbo is on, offers the other way with what it does and how long the restart takes, and asks Core to switch it; her calls stay off the work-steps sheet, and without Core she says Core is needed.  
   Checked by: node tools/check/test_stations.js voice/aurora (turbotest.js)
10. A question about any station is answered from that station's own words; a short name (Hub, Fit, Pdf) counts only when the question is about it. Her model gets the conversation so far (spoken questions too, never her "Let me think…") and is told to follow it, to talk warmly, to answer at length when the question needs it, to say plainly when it does not know, and never to invent a feature.  
   Checked by: node tools/check/test_stations.js voice/aurora (conversationtest.js)
11. Share → Ask Aurora: she says what was shared and keeps the text in her field until the owner asks or sends; a file
   with no text is pointed to Meridian Chat; switched off, she does nothing.  
   Checked by: node tools/check/test_stations.js voice/aurora (sharetest.js)
12. She identifies as "Aurora, Meridian Intelligent Assistant", an intelligent system, never as an "AI assistant".
   Checked by: node tools/check/test_stations.js voice/aurora (aurorapowertest.js).
13. A plan has at most six steps, only asks of this build with their declared inputs, and only addresses, folders and ports
   that stand in the request; anything else is refused whole. What changes the phone or files, takes long or was guessed
   waits for the owner's yes; a failed step stops the plan; what nothing checked is said to be unchecked.  
   Checked by: node tools/check/test_stations.js voice/aurora (plantest.js)
