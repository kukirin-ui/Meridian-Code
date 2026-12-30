/* Core: hold a button to read what it does (front/core). Like the item help of a computer's setup screen: the sentence stands in the
   help line at the foot of the page and nothing is started. A test (test/uefitest.js) walks every page and stops the build when a
   button has no sentence here.
   W.CoreWhat.of(element) the sentence, "" when there is none; .wire(root, say) listens for the hold and gives say() the sentence. */
(function (W) {
  "use strict";
  var HOLD = 450, FAR = 12;
  /* attribute, or attribute=value when its values do different things */
  var SAYS = {
    "data-tab-ui": "Opens this part of Core.", "data-map": "Opens or closes the ring: every part of Core, the four apps and their shortcuts.", "data-map-page": "Opens this page.", "data-tab": "Opens this page.", "data-go": "Opens the page where this is looked after.",
    "data-mode-ui=ez": "One simple screen: the phone, its heat and memory, and the Guide.", "data-mode-ui=adv": "Every page and setting of Core.",
    "data-key=back": "Goes back to the page before.", "data-key=mode": "Changes between the simple screen and all pages.", "data-key=exit": "Shows the changes that wait and saves them, or leaves Core as it was.",
    "data-guide": "Opens the Guide: say what you want to do and it leads you there step by step.", "data-sysmap": "Shows what the five apps do at this moment, as a picture.",
    "data-app-open": "Opens this app.", "data-fold": "Opens this line and shows its details; again closes it.", "data-details": "Shows everything Core answered, as it answered it. For experts.",
    "data-tape": "Shows more or less time in all charts at once.", "data-platsec": "Shows these facts about the phone and where each comes from.", "data-plat": "Reads the phone anew and builds its profile again. Takes a few seconds.",
    "data-heat": "Moves this limit up or down. It counts for all heavy work in the five apps.", "data-heat-on": "Heat Guard on: hot, heavy work stands still and goes on when it has cooled. Off: only Android's own protection.",
    "data-heat-own": "A limit only for this kind of work.", "data-heat-as": "Gives this work the common limit again.",
    "data-gov-refresh": "Asks again who holds the phone now.", "data-board-refresh": "Asks every part of Core for its state now.", "data-board-all": "Shows also the parts that are in order.",
    "data-hard-enable": "Cuts all apps off the internet with a VPN that leads nowhere. Meridian keeps working.", "data-hard-disable": "Gives the internet back.", "data-net-refresh": "Tries the connection again.",
    "data-mv-tab=mem": "The memory as layers: which model holds how much.", "data-mv-tab=speed": "A point for every answer: how many tokens a second it ran at.", "data-mv-tab": "Another picture of the models: their memory or their speed.",
    "data-port-start": "Starts this model now, when it fits into the free memory. Otherwise it starts by itself when it is needed.", "data-port-stop": "Stops this model and frees its memory. It starts again when something needs it.",
    "data-ports=refresh": "Asks every port whether it answers.", "data-ports=deep": "Reads what each model server really is: its process, its memory, its command.", "data-ports=fit": "On: a model that does not fit into the free memory is not started. Off: started anyway, and Android may close apps.",
    "data-mdl-pick": "Shows the models on the phone and lets you choose the one for this port.", "data-mdl-use": "Puts this model on the port. The old one stays on the phone.", "data-mdl-get": "Downloads this model and puts it on the port.",
    "data-mdl-compare": "Every large model answers the same twice, about eight minutes. Then its speed stands beside its name. Your choice stays.", "data-mdl-cores": "Tries which processor cores answer fastest and keeps the best, about five minutes.",
    "data-mdl-shipped": "Puts the port back to the model and settings Meridian came with.", "data-mdl-undo": "Takes the last change of this port back.", "data-mdl-trash": "Moves this model to the bin. It can be brought back until you empty the bin.",
    "data-mdl-restore": "Brings this model back from the bin.", "data-mdl-empty": "Deletes everything in the bin for good and frees its space. Asks twice.", "data-mdl-cancel": "Drops this unfinished download.", "data-mdl-reread": "Reads the folder of models again.", "data-mdl-hf": "Opens Hugging Face, where models are found. Paste a file's link here to download it.",
    "data-port-fetch": "Downloads the model this port is meant for.",
    "data-srch=look": "Asks the search whether it answers and how many cards it knows.", "data-srch=log": "Shows the last lines the search wrote.", "data-srch-fix=fresh": "Throws the half-built search away and builds it from the first card.", "data-srch-fix": "Goes on building the search where it stopped.",
    "data-health-refresh": "Looks at everything again now.", "data-repair": "Core repairs this one now and says how it went.", "data-mode": "On: Core repairs what it knows by itself, at most three times a day each, and never deletes your files. Off: it only tells you.",
    "data-selftest=quick": "Checks all five apps in about 5 minutes. Leave the phone unlocked and do not touch it.", "data-selftest=full": "Checks all five apps with every function, about 50 minutes. Leave the phone unlocked and do not touch it.",
    "data-selftest-stop": "Stops the running Self-Test.", "data-selftest-aurora": "The quick test, and Aurora tells you what it found.", "data-selftest-refresh": "Reads the last result again.",
    "data-eye-open": "What the apps saw wrong on their own pages: repaired, or still open.",
    "data-learn-kind": "Shows only this kind.", "data-learn-page": "Turns the page.", "data-learn-export": "Writes everything learned into one file in Download/Meridian.", "data-pack": "Opens the knowledge pack that all apps read.", "data-pb": "Has Parallel try the playbooks in a sandbox, without touching your files.",
    "data-au=start": "Aurora begins to listen for her name.", "data-au=stop": "Aurora stops listening; the microphone is free.", "data-au=permit": "Asks Android for the microphone.", "data-au=proposals": "Shows what Aurora would like to change in herself. Nothing changes without your yes.",
    "data-au-power": "Switches Aurora on or off in all five apps.", "data-au-turbo": "On: her model gets the fastest cores and the graphics chip. Her port starts anew, 1 to 4 minutes.", "data-au-wake": "On: she comes when you say Aurora.", "data-au-high": "High hears her name from further away, and sometimes by mistake.",
    "data-au-barge": "On: you can speak while she speaks, and she stops.", "data-au-learn": "Learns: she remembers what helped. Paused: nothing new is kept.", "data-au-dl": "Downloads this part of Aurora to the phone.", "data-au-studio": "Opens the studio for her voice, ears and wake word.",
    "data-online-hours": "How long the way in stays open. Then it closes by itself.", "data-online-on": "Opens a way for Claude or another agent, with a new address. Every risky step still asks you.", "data-online-off": "Closes the way in at once.",
    "data-online-copy": "Copies the address to give to the agent.", "data-claude-all": "Shows every step of the last visit.", "data-claude-open": "Faults found on phones: those this release repaired, or those still open.", "data-learn-part": "Knowledge in three windows: what it holds, what was learned, what your own model can learn from.",
    "data-ts-tab": "Another side of the theme.", "data-look": "Tries this look. It counts for all apps after Save & Exit.", "data-ts": "Works on the theme. It counts after Save & Exit.", "data-ts-set": "Changes this in the theme. It counts after Save & Exit.",
    "data-look-style": "The colours of this screen only.", "data-look-scale": "How large everything on this screen is.", "data-look-lights": "The moving lights in all five apps.", "data-look-motion": "When the lights may move. Auto rests them when the phone is hot or low.",
    "data-ts-app": "The look of this one app.", "data-ts-clear": "Follows the theme again.", "data-ts-fix": "Changes this colour so that it can be read.", "data-ts-seedmode": "Whether the theme made from one colour is dark or light.",
    "data-save": "Saves the changes that wait.", "data-discard": "Forgets the changes that wait.", "data-defaults": "Brings this screen's own look back.",
    "data-au-ok": "Lets Aurora change this in herself. It can be taken back.", "data-copy": "Copies the line, to paste it in Termux.",
    "data-ev-open": "Shows what Core knows about this: when it began and what was tried.", "data-ev-copy": "Copies the record, to send it to somebody.", "data-ev-ask": "Aurora explains this one in plain words.", "data-leave": "Puts it aside for a day.",
    "data-online-allow": "Yes: the agent may do exactly this. Read it first.", "data-online-refuse": "No: it is not done, and the agent is told so.", "data-online-revoke": "Sends this agent out; it needs your yes to come back.", "data-online-watch": "Shows every step of the agent as it happens.",
    "data-tell": "Sends your answer to the agent.", "data-permit": "Lets Core give commands to Termux. Android asks once.", "data-termux-link": "Copies one line and opens Termux: paste it there and the two are connected.", "data-termux-remove": "Removes an old add-on that stands in the way of the right Termux.", "data-termux-reopen": "Opens Android's installer again for the file that is already here.",
    "data-start=setup.run": "Installs whatever is missing, in the right order, and leaves the rest. Can be run again at any time.", "data-start=setup.all": "Runs setup and then installs every other package Meridian can use: the Coder's tools, all languages and ffmpeg. A large download.", "data-start=setup.tools": "Installs extra tools for the Coder. Meridian works without them.", "data-start=setup.mobile": "Downloads now over mobile data.",
    "data-start=care.run": "Does the upkeep now: tidies the knowledge, checks the backups and Meridian's own files.", "data-start=learn.run": "Writes the proven work as training data to Download/meridian-train.", "data-start=diagnostics.run": "Writes everything Core knows about its state into one file, to send when something is wrong.",
    "data-mobile-always": "Whether large downloads may always use mobile data.", "data-setup-drawer": "Shows the packages in this group.", "data-check": "Looks what is installed. Changes nothing.", "data-remove": "Deletes this folder of an older Meridian. Nothing uses it any more.",
    "data-offer": "Downloads Chat's own model with its adapters.", "data-offer-no": "Leaves it. It stays here if you want it later.",
    "data-termux-connect": "Copies one line and opens Termux: paste it there and the two are connected.", "data-termux-install": "Checks Termux and installs what it needs.",
    "data-pair": "Opens Android's Wireless debugging. Tap Pair with code there and type the six digits into Core's notification.", "data-usb": "Connects over USB debugging, for a phone without Wi-Fi.", "data-reconnect": "Starts Core's helper again with the pairing you have.", "data-elev-refresh": "Reads the state of the connection again.",
    "data-mode-on": "Only Meridian and the basics run while you work. Turn off puts everything back.", "data-mode-off": "Puts the other apps back as they were.", "data-mode-auto": "On: comes by itself while Meridian is used, and goes a quarter of an hour later.", "data-mode-msg": "Whether this app may be stopped too. Its messages can then come late."
  };
  function of(el) {
    for (var e = el, up = 0; e && e.attributes && up < 4; e = e.parentElement, up++) {
      var best = "", l = 0;
      for (var i = 0; i < e.attributes.length; i++) {
        var a = e.attributes[i], both = SAYS[a.name + "=" + a.value], one = SAYS[a.name];
        if (both && l < 2) { best = both; l = 2; } else if (one && l < 1) { best = one; l = 1; }
      }
      if (best) return best;
    }
    return "";
  }
  function wire(root, say) {
    var t = 0, x = 0, y = 0, held = 0;
    function off() { if (t) { W.clearTimeout(t); t = 0; } }
    root.addEventListener("pointerdown", function (ev) {
      off(); held = 0; var b = ev.target && ev.target.closest ? ev.target.closest("button") : null, s = b ? of(b) : ""; if (!s) return;
      x = ev.clientX; y = ev.clientY;
      t = W.setTimeout(function () { t = 0; held = Date.now(); say((b.textContent || b.getAttribute("aria-label") || "").trim().slice(0, 40), s, !!b.disabled); }, HOLD);
    }, true);
    root.addEventListener("pointermove", function (ev) { if (t && (Math.abs(ev.clientX - x) > FAR || Math.abs(ev.clientY - y) > FAR)) off(); }, true);
    ["pointerup", "pointercancel", "scroll"].forEach(function (n) { root.addEventListener(n, off, true); });
    /* the finger that held a button does not press it as well */
    root.addEventListener("click", function (ev) { if (held && Date.now() - held < 5000) { held = 0; ev.preventDefault(); ev.stopImmediatePropagation(); } }, true);
    root.addEventListener("contextmenu", function (ev) { if (held || t) ev.preventDefault(); }, true);
  }
  W.CoreWhat = { of: of, wire: wire, SAYS: SAYS };
})(typeof window !== "undefined" ? window : globalThis);
