/* MERIDIAN_DOOR  meridian-door.js (voice/aurora): the front door (not engine/router, which picks a model server for a job,
   nor meridian-router.js, which picks knowledge cards). Whatever the owner types or says to Aurora goes to
   the engine that does it: a new program or web page to Code on request, a change to a project folder to the Coder,
   pasted code with an error to the Fixer, an Android app to the Lab, a picture to Media, a web page to NullCloud, a
   plain question to Chat. Cheapest first, a model only when nothing else can tell (the layered router that semantic
   routing work recommends: rules, then embeddings, then a model for what stays ambiguous):
     1 a verb chip            the owner said which (Make, Fix, Test, Draw, Read, Ask): no guessing at all
     2 rules                  what the words show beyond doubt: a project path, a link, a traceback, an APK
     3 meaning                Core's embedding model (job "embed", port 8084, woken by Core) compares the request with
                              the example sentences of each route (EXAMPLES, plus the owner's corrections); a route
                              wins when its best two neighbours are near enough (THRESHOLD) and clearly ahead of the
                              next route (MARGIN). Qwen3-Embedding is multilingual, so Croatian works without the
                              translator; English is the first language of the examples.
     4 the model              only when meaning is unsure: one short answer held to the route names by a grammar
     without Core             the same examples by shared words (no model, offline), marked as a guess
   A question that asks for nothing to be made never wakes the embedding model: it is Chat's (wantsWork).
   The owner's correction ("no, that is for the Lab") becomes an example at once (learn); the vectors of the examples
   are made once and kept on the page (localStorage, int8), so a request costs one embedding.

   window.MeridianDoor
     pick(text, { route? })  -> Promise<{ route, name, by: "verb"|"rule"|"embed"|"model"|"words"|"default", score,
                                          margin, second, why }>
     wantsWork(text)         -> true when the text asks for something to be made, changed, tested, drawn or read
     go(route, text)         -> { ok, why }  sends the request to its engine's page, filled in, for the owner to start
     learn(text, route)      the owner's correction: an example of that route from now on
     tune(threshold, margin) the operating point, measured on held-out sentences (tools/bench/router)
     ROUTES, VERBS, EXAMPLES, THRESHOLD, MARGIN, _vectors (tests) */
(function (W) {
  "use strict";
  if (W.MeridianDoor) return;

  var ROUTES = {
    codegen: { name: "Code on request", app: "parallel", page: "Coder", what: "writes a new program, script or web page and tests it" },
    forge: { name: "Forge", app: "parallel", page: "Coder", what: "builds a bigger project of several programs" },
    coder: { name: "Coder", app: "parallel", page: "Coder", what: "changes, fixes or tests a project folder you already have" },
    fixer: { name: "Fixer", app: "parallel", page: "Fixer", what: "finds and fixes the error in code you pasted" },
    lab: { name: "Android Lab", app: "parallel", page: "Labs", what: "works on Android's own parts on this phone: HALs, drivers, the kernel, device trees and SELinux, and tests them here" },
    media: { name: "Media", app: "parallel", page: "Media", what: "makes pictures, scenes and animations" },
    web: { name: "NullCloud", app: "nullcloud", page: "", what: "reads and sums up web pages" },
    chat: { name: "Chat", app: "chat", page: "", what: "answers" }
  };
  /* the verb chips: the owner says which, nothing is guessed */
  var VERBS = [
    { id: "make", label: "Make", route: "codegen", hr: "Napravi" }, { id: "fix", label: "Fix", route: "coder", hr: "Popravi" },
    { id: "test", label: "Test", route: "coder", hr: "Testiraj" }, { id: "draw", label: "Draw", route: "media", hr: "Nacrtaj" },
    { id: "read", label: "Read", route: "web", hr: "Pročitaj" }, { id: "compare", label: "Compare", route: "chat", hr: "Usporedi" },
    { id: "ask", label: "Ask", route: "chat", hr: "Pitaj" }
  ];
  /* the examples: every route 25 English and 15 Croatian sentences as people type them on a phone,
     then 8 near-misses that belong to it but read like another route, so the nearest neighbour learns meaning, not
     words; none is in or near tools/bench/router/cases.json, the held-out set that measures them */
  var EXAMPLES = {
    codegen: [
      /* English */
      "write a python script that renames my photos by date", "make a landing page for my bakery", "build a small web app to track expenses",
      "create a command line tool that converts csv to json", "write a bash script to back up my notes every night", "make me a website with a contact form",
      "generate a todo app in javascript", "write a program that sorts a list of names", "i need a landing page for an app launch",
      "code a calculator in c", "can u make a little web page that shows a random quote", "python script to download every image from a list of urls",
      "write a node script that resizes pictures in a folder", "i want a html page with a bmi calculator", "make a simple timer page with start and stop",
      "write me a shell script that cleans my downloads folder", "a script that sends me a reminder at 8 every morning", "create a json to csv converter in python",
      "make a tic tac toe game in one html file", "build a qr code generator page", "write a function that checks if a word is a palindrome",
      "small python tool that renames files to lowercase", "write a little password generator page", "make a portfolio page for a photographer",
      "need a script that merges two csv files",
      /* Croatian */
      "napravi mi web stranicu za frizerski salon", "napiši skriptu koja broji riječi u datoteci", "trebam landing page za aplikaciju",
      "napiši python skriptu koja preimenuje datoteke", "napravi stranicu s kalkulatorom kamata", "treba mi skripta za backup mape svaku noć",
      "napravi igru pogađanja broja u pythonu", "izradi jednostavnu web stranicu za restoran", "napiši program koji pretvara kune u eure",
      "napravi html stranicu s odbrojavanjem do ljeta", "skripta koja šalje obavijest kad se baterija napuni", "napravi mali alat koji spaja pdf datoteke",
      "isprogramiraj kalkulator za plaću", "napravi landing stranicu za kafić", "napiši skriptu koja sortira slike po datumu",
      /* near-misses */
      "write a new python script that fixes the encoding of text files", "make a web page that reads an rss feed and lists the titles", "draw a chart of my expenses with a small python script",
      "create a new android-style looking html page, just a web page", "write a script that tests if my server answers", "napiši novi program koji popravlja razmake u tekstu",
      "napravi web stranicu koja prikazuje sliku dana", "nova skripta koja čita članke s weba i sprema ih",
      /* Android apps, moved from lab (a new Android app is an app to write; Labs works on Android's own parts) */
      "make an android app that shows the battery level", "build an android app with one button", "create a simple android notes app",
      "make an android app that counts steps", "package a notes app as an apk", "create an android app that shows the weather",
      "i need an android app with a dark theme and two tabs", "make an android widget for my calendar", "build an apk that scans qr codes",
      "make a flashlight app for android", "android app that reminds me to drink water", "build an android app that records audio",
      "create an android game with one level", "make an android app for a shopping list", "build an android app with a login screen",
      "make an android app that shows the cpu temperature", "napravi android aplikaciju za bilješke", "napravi android aplikaciju za brojanje koraka",
      "izradi apk za bilješke", "napravi android aplikaciju za vremensku prognozu", "napravi widget za android",
      "izradi apk koji skenira qr kodove", "napravi aplikaciju svjetiljku za android", "aplikacija za android koja podsjeća na vodu",
      "napravi android igru s jednom razinom", "android aplikacija sa zaslonom za prijavu", "make an app for my phone, android, not a web page",
      "draw the icon and build the android app around it", "napravi aplikaciju za mobitel, android, ne web stranicu"
    ],
    forge: [
      /* English */
      "build a whole project with a server, a client and a database", "make a suite of tools that work together", "create a game engine with several modules",
      "build an inventory system with a web front end and an api", "a project of three programs that talk to each other", "build a full social app: api, database, web client and admin",
      "i need a complete shop system with several services", "make a multiplayer game with a server and a client", "create a platform with users, payments and a dashboard",
      "set up a whole project: backend, frontend and tests", "build a home automation system with a hub and several devices scripts", "make an app made of a scraper, an api and a web ui",
      "a big project: crm with api, database and reports", "build a learning platform with courses, quizzes and accounts", "create a chat system with a server, bots and a web client",
      "make a full booking platform for a hotel", "plan a project with several programs that share one database", "build a monitoring stack: collector, storage and graphs",
      "make a delivery tracking system with driver app and dispatcher panel", "a complete blog engine with editor, api and themes", "build me a little operating system of tools that work together",
      "create a backend and frontend for a recipe sharing site", "make a project with microservices and a gateway", "a whole system for a library: catalogue, loans, api and web",
      "build a full stack app for tracking workouts",
      /* Croatian */
      "napravi cijeli projekt s poslužiteljem i klijentom", "napravi cijelu platformu za webshop s više servisa", "treba mi sustav od više programa za praćenje skladišta",
      "napravi igru s poslužiteljem i klijentima", "složi projekt: backend, frontend i testovi", "napravi kompletan sustav za rezervacije stolova",
      "veći projekt s api, bazom i nadzornom pločom", "napravi aplikaciju koja ima server, bazu i web sučelje", "izradi sustav za školu: ocjene, raspored i roditelji",
      "napravi platformu za oglase s korisnicima i plaćanjem", "cijeli sustav za dostavu hrane, aplikacija i panel", "projekt od nekoliko servisa koji dijele bazu",
      "napravi chat sustav sa serverom i klijentom", "izradi kompletnu aplikaciju za teretanu s administracijom", "složi mi više alata koji rade zajedno",
      /* near-misses */
      "build a whole new project, not a single script: api plus web plus worker", "fix nothing, start fresh: a full system with server and clients", "make a website, but a big one with backend, database and admin",
      "an android app plus its own server and database, all of it", "write several programs that together draw live charts from sensor data", "napravi novi veliki projekt, ne samo jednu skriptu",
      "web stranica s backendom, bazom i administracijom, cijeli sustav", "aplikacija i server i baza, sve skupa od nule"
    ],
    coder: [
      /* English */
      "fix the failing test in my project", "add a --json flag to my tool in ~/projects/cli", "refactor the parser in my repo",
      "test this project and fix what breaks", "the build in my project folder fails, fix it", "change the login code in my app folder",
      "make my existing script faster", "run the tests of my project", "in ~/projects/shop the cart total is wrong, fix it",
      "add dark mode to my existing app in ~/projects/notes", "my project wont build since the last change", "go through my repo and fix the lint errors",
      "the tests in my folder fail after i updated python", "make the search in my project faster", "rename the config option in my tool and update its uses",
      "my script in ~/projects/backup stopped working", "add logging to my existing server code", "clean up the code in my project, its messy",
      "write unit tests for my existing module", "upgrade my project to the new api version", "the app in my folder crashes when i click save",
      "add input checks to the form handling in my repo", "port my existing script from python 2 to 3", "find the bug in my project that makes the totals off by one",
      "my code base has duplicate functions, merge them",
      /* Croatian */
      "popravi test koji pada u mom projektu", "dodaj opciju u moj postojeći program", "testiraj moj projekt",
      "popravi grešku u mom projektu ~/projects/racuni", "dodaj tamni način u moju postojeću aplikaciju", "testovi mi padaju nakon promjene, popravi",
      "ubrzaj pretragu u mom projektu", "očisti kod u mojoj mapi projekta", "u mom programu gumb spremi ne radi",
      "napiši testove za moj postojeći kod", "prebaci moj projekt na novu verziju biblioteke", "moj skript za backup više ne radi",
      "dodaj provjeru unosa u moju formu", "pronađi zašto mi projekt ne prolazi build", "promijeni naziv opcije u mom alatu",
      /* near-misses */
      "make my existing website faster, its in ~/projects/site", "draw nothing, just fix the chart code in my project", "add an android build step to my existing project folder",
      "the code i already have in ~/projects/x gives an error, look at it", "add checks for the page code that's already in my folder", "u mom postojećem projektu stranica sporo radi",
      "popravi kod koji već imam u mapi projekta", "dodaj novu funkciju u program koji već imam",
      /* Android apps, moved from lab (fixing, testing or signing my Android app is work on my app; Labs works on Android's own parts) */
      "test my apk on the phone", "why does my android app crash on start", "test my android app, it freezes on the second screen",
      "on android 14 my app dies right away, try it in the lab", "click through every screen of my android app automatically", "install my apk and check the logs when it opens",
      "does my app work in landscape, test it on the device", "test the battery use of my android app", "sign my apk with my key and put it on the device",
      "testiraj moju aplikaciju na mobitelu", "testiraj moju aplikaciju, smrzne se na drugom ekranu", "pokreni testove moje android aplikacije na mobitelu",
      "instaliraj moj apk i pogledaj logove", "testiraj radi li moja aplikacija na androidu 15", "fix my android app, it crashes on start, the apk is in downloads",
      "test the android app i made, not a project folder", "write a script that builds and installs my apk", "popravi moju android aplikaciju, ruši se",
      "testiraj apk na uređaju, ne kod"
    ],
    fixer: [
      /* English */
      "this code crashes with a traceback, why", "fix this function, it returns the wrong value", "here is my code and the error it gives",
      "why does this throw a null pointer exception", "my snippet prints the wrong output, fix it", "IndexError: list index out of range in my loop, here is the code",
      "this snippet gives undefined instead of the sum", "got TypeError: unsupported operand type(s) for +: 'int' and 'str'", "my function returns None, why? def f(x): x * 2",
      "KeyError when i read a dict key, code below", "this java gives ArrayIndexOutOfBoundsException", "ZeroDivisionError in my average function",
      "why is this loop infinite: while i < 10: print(i)", "Uncaught ReferenceError: foo is not defined, what did i do wrong", "my regex does not match the email, here it is",
      "ValueError: invalid literal for int() with base 10", "the code below prints the list backwards, it should not", "error: expected ';' before 'return' in my c code",
      "this sql query gives a syntax error near FROM", "AttributeError: 'NoneType' object has no attribute 'split'", "my recursion never stops, code attached",
      "this async function returns a promise not the value", "segfault in this c snippet", "IndentationError: unexpected indent, here's my code",
      "cannot find symbol error in this java class",
      /* Croatian */
      "ovaj kod baca grešku, popravi ga", "ovaj kod javlja IndexError, evo ga", "funkcija mi vraća None, zašto",
      "dobijem TypeError kad zbrajam", "petlja mi se nikad ne zaustavi, evo koda", "javlja mi KeyError u rječniku",
      "ovaj java kod baca iznimku", "dijeljenje s nulom u mojoj funkciji", "regex mi ne prepoznaje email",
      "greška sintakse u ovom sql upitu", "kod ispisuje krivi rezultat, pogledaj", "zašto mi ovo vraća undefined",
      "evo greške i koda, što ne valja", "segfault u ovom c kodu", "IndentationError u mom kodu",
      /* near-misses */
      "fix this code i pasted, not my project, just this snippet", "here is a short script with an error, make it work", "this test i pasted fails with AssertionError, why",
      "the web page code below throws an error in the console", "my android java snippet crashes with NullPointerException", "ovaj isječak koda baca grešku, popravi samo njega",
      "zalijepio sam kod s greškom, što je krivo", "ova stranica u html-u javlja grešku u konzoli, evo koda"
    ],
    lab: [
      /* Android's own parts on this phone (HALs, drivers, kernel, device trees, SELinux, init) and tests of them here;
         a request about an app's own code is codegen's (a new app) or coder's (my app) */
      /* English */
      "build the power HAL for this phone from my source", "my camera HAL crashes at boot, find out why", "write a kernel driver for a gpio button",
      "compile the kernel module for my sensor", "fix the device tree so the display panel is found", "add an sepolicy rule so my service can read the sensor",
      "selinux denies my daemon, look at the avc lines", "write an init rc service that starts my daemon at boot", "check the vintf manifest against the hals on this phone",
      "test which hals this phone really has", "does the vibrator hal work on this phone", "run the kernel selftests that fit this phone",
      "my aidl hal fails to register, help", "make a dts overlay for an extra i2c device", "port the audio hal from the older vendor tree",
      "check if my kernel config has the right options for binder", "bring my vendor partition files in and inspect them", "unpack this boot image and show the ramdisk",
      "build a kernel from the source i copied into the sandbox", "test the thermal hal readings on the device", "write an android.bp for my native service",
      "fix the kconfig so the driver gets built", "check the selinux contexts of my files", "does this kernel have the usb gadget driver",
      "practice on a broken hal stack with two faults",
      /* Croatian */
      "napravi HAL za senzor na ovom mobitelu", "kernel driver mi ne učitava modul, pogledaj", "popravi device tree za ekran",
      "selinux blokira moj servis", "dodaj sepolicy pravilo za moj daemon", "napiši init servis koji se pali pri bootu",
      "provjeri vintf manifest na mobitelu", "testiraj koje HAL-ove ovaj mobitel ima", "radi li vibrator hal na mobitelu",
      "kompajliraj kernel iz izvora u sandboxu", "raspakiraj boot image i pokaži ramdisk", "uvezi vendor datoteke i pregledaj ih",
      "pokreni testove kernela na ovom mobitelu", "napiši android.bp za moj nativni servis", "provjeri kernel config za binder",
      /* near-misses */
      "the log says android.hardware.power is not found, fix my hal", "write a small c program, but as a kernel module for this phone", "read the kernel docs about binder and then check this phone",
      "show which hal on this phone talks to which driver", "a whole vendor tree: hals, drivers, sepolicy and init, all together", "what does selinux on this phone say about my service, check it",
      "popravi kod mog HAL-a u sandboxu", "napiši kernel modul, ne aplikaciju"
    ],
    media: [
      /* English */
      "draw a sunset over the sea", "make a picture of a robot", "create an animation of a bouncing ball",
      "make a logo for my company", "render a 3d scene of a city", "draw a dragon flying over a castle",
      "make an image of a cozy reading corner", "animate a spinning planet", "create a pixel art sword",
      "make a cartoon of a dog surfing", "render a car in a neon city at night", "i want a picture of a forest in autumn",
      "draw a simple icon of a cloud", "make a gif of a cat waving", "design a poster for a music festival",
      "create a watercolor style painting of a harbor", "make a banner image for my youtube channel", "render a low poly island",
      "draw a portrait of a made up astronaut", "animate falling snow over a village", "make a sticker of a happy cactus",
      "create a background image with soft gradients", "draw a map of a fantasy kingdom", "make a short loop animation of waves",
      "render a product shot of a coffee cup",
      /* Croatian */
      "nacrtaj mačku", "napravi sliku planine", "napravi animaciju",
      "nacrtaj zmaja iznad dvorca", "napravi sliku jesenske šume", "animiraj planet koji se vrti",
      "nacrtaj ikonu oblaka", "napravi gif mačke koja maše", "dizajniraj plakat za koncert",
      "napravi pozadinu s mekim bojama", "nacrtaj kartu izmišljenog kraljevstva", "animacija valova u petlji",
      "napravi naljepnicu sretnog kaktusa", "nacrtaj portret astronauta", "animiraj lopticu koja skače",
      /* near-misses */
      "draw a picture for my web page header, just the image", "make an animation, not an app, of a rocket launch", "create the art for my android app icon",
      "picture of a server room for my blog post", "draw how a neural network looks, an image", "nacrtaj sliku za moju web stranicu",
      "napravi animaciju, ne aplikaciju", "slika robota za naslovnicu"
    ],
    web: [
      /* English */
      "summarise this article", "read this web page and give me the key points", "what does this link say",
      "get the recipe from this page", "fetch the news about phones", "sum up this page for me",
      "whats the main point of this article", "read the docs at this link and tell me how to install", "give me the headlines from this news site",
      "pull the ingredients from this recipe page", "what does this forum thread conclude", "check this product page and tell me the price",
      "translate and summarise this german article", "tldr this blog post", "get the table from this wikipedia-like page",
      "read this pdf link and list the key numbers", "what are people saying in this review page", "find the release date on this page",
      "summarise the terms of service at this url", "open the page and tell me if its still in stock", "read the changelog page and list whats new",
      "extract the contact email from this site", "give me 3 bullet points from this link", "what does this github readme say it does",
      "skim this long article and tell me if its worth reading",
      /* Croatian */
      "sažmi ovaj članak", "pročitaj ovu stranicu", "sažmi ovu stranicu",
      "što je glavna poruka ovog članka", "pročitaj upute na ovom linku", "izvuci sastojke s ove stranice recepta",
      "koliko košta ovaj proizvod na stranici", "prevedi i sažmi ovaj članak", "ukratko o čemu piše ovaj blog",
      "izvuci tablicu s ove stranice", "pročitaj recenzije na ovoj stranici", "nađi datum izlaska na ovoj stranici",
      "što kaže ovaj link", "daj mi tri glavne točke s ove stranice", "je li ovo još dostupno, pogledaj stranicu",
      /* near-misses */
      "read this web page, dont build one", "summarise this article about android apps", "what does this page say about the error i get",
      "get the code example from this docs page and explain it", "read this link about drawing tips and sum it up", "pročitaj ovu stranicu, nemoj je raditi",
      "sažmi članak o programiranju s ovog linka", "što piše na stranici o ovoj grešci"
    ],
    chat: [
      /* English */
      "what is a binary tree", "explain how recursion works", "how are you",
      "what is the difference between tcp and udp", "tell me a joke", "which is better python or javascript",
      "compare rust and go", "what time zone is croatia in", "how does a hash map work",
      "whats a good book about history", "how many cups in a litre", "what is an api in simple words",
      "should i learn python or javascript first", "what does ram do", "give me a fun fact",
      "how do i stay focused when studying", "what is the capital of australia", "explain what a docker container is",
      "thanks a lot", "good morning", "what is machine learning",
      "how do vaccines work", "what's the weather like on mars", "can you recommend a movie for tonight",
      "what is the difference between git and github",
      /* Croatian */
      "kako radi rekurzija", "što je binarno stablo", "kako radi hash mapa",
      "preporuči mi dobru knjigu", "što radi ram", "reci mi zanimljivost",
      "kako se bolje koncentrirati", "glavni grad australije", "što je docker",
      "dobro jutro", "što je strojno učenje", "kakvo je vrijeme na marsu",
      "preporuči film za večeras", "razlika između gita i githuba", "zahvaljujem na pomoći",
      /* near-misses */
      "what is the best way to fix a flat bike tyre", "any tips for sketching animals by hand", "what makes a good web page design",
      "how do android apps get installed, just curious", "explain how tests work in programming", "kako se crta mačka, savjeti",
      "što je bolje za web stranicu, wordpress ili nešto drugo", "objasni mi kako rade testovi"
    ]
  };
  var CFG = { threshold: 0.55, margin: 0.03, instruct: "Given a request typed to a phone assistant, find requests that need the same kind of work" }, LEARN_KEY = "meridian-route-learned-v1", VEC_KEY = "meridian-route-vectors-v1";

  /* the owner's corrections, kept where the family keeps shared state (ROUTER-REVIEW 6): Core's data, namespace
     "aurora.door", one row a correction (key from its text, so the same text is one row), the newest 500. A correction in
     Chat counts in Parallel. This page's localStorage only when Core does not answer; those move into Core once it does.
     Each app still keeps its own vectors. */
  var DOOR_NS = "aurora.door", LEARN_CAP = 500;
  function coreData() {
    var M = W.MeridianData;
    try { return M && typeof M.list === "function" && typeof M.put === "function" && String(M.available()) === "1" ? M : null; } catch (e) { return null; }
  }
  function local() { try { var x = JSON.parse(W.localStorage.getItem(LEARN_KEY) || "[]"); return Array.isArray(x) ? x : []; } catch (e) { return []; } }
  function rowKey(t) { return "l" + hash(String(t)); }
  function fromCore(M) {
    var o = {}; try { o = JSON.parse(M.list(DOOR_NS) || "{}") || {}; } catch (e) { o = {}; }
    var out = [];
    Object.keys(o).forEach(function (k) { try { var x = JSON.parse(o[k]); if (x && typeof x.t === "string" && ROUTES[x.r]) out.push({ k: k, t: x.t, r: x.r, at: Number(x.at) || 0 }); } catch (e) { } });
    return out.sort(function (a, b) { return a.at - b.at; });
  }
  function keepCap(M, rows) {
    if (rows.length <= LEARN_CAP || typeof M.del !== "function") return rows;
    rows.slice(0, rows.length - LEARN_CAP).forEach(function (x) { try { M.del(DOOR_NS, x.k); } catch (e) { } });
    return rows.slice(-LEARN_CAP);
  }
  /* corrections made while Core was away: into Core, then out of this page */
  function moveLocal(M) {
    var l = local(); if (!l.length) return;
    var all = true;
    l.forEach(function (x, i) { if (!x || !x.t || !ROUTES[x.r]) return; try { if (M.put(DOOR_NS, rowKey(x.t), JSON.stringify({ t: x.t, r: x.r, at: Number(x.at) || (Date.now() - l.length + i) })) === "") all = false; } catch (e) { all = false; } });
    if (all) try { W.localStorage.removeItem(LEARN_KEY); } catch (e) { }
  }
  function learned() {
    var M = coreData();
    if (!M) return local().map(function (x) { return { t: x.t, r: x.r }; });
    try { moveLocal(M); return keepCap(M, fromCore(M)).map(function (x) { return { t: x.t, r: x.r }; }); } catch (e) { return local(); }
  }
  function learn(text, route) {
    if (!ROUTES[route] || !String(text || "").trim()) return false;
    var x = { t: String(text).slice(0, 300), r: route, at: Date.now() }, M = coreData();
    if (M) { try { if (M.put(DOOR_NS, rowKey(x.t), JSON.stringify(x)) !== "") { keepCap(M, fromCore(M)); return true; } } catch (e) { } }
    var l = local().filter(function (y) { return y.t !== x.t; }); l.push(x);
    try { W.localStorage.setItem(LEARN_KEY, JSON.stringify(l.slice(-LEARN_CAP))); } catch (e) { }
    return true;
  }
  function examples() {
    var out = [];
    Object.keys(EXAMPLES).forEach(function (r) { EXAMPLES[r].forEach(function (t) { out.push({ t: t, r: r }); }); });
    return out.concat(learned());
  }

  /* ---- 1 and 2: what needs no guessing. Only small talk and plain questions stay Chat's without meaning being asked:
     people on a phone name the thing ("python thing that…", "one page site…") as often as they use a verb, so a verb list
     is a hint (wantsWork), never a gate (docs/history/reviews/ROUTER-REVIEW.md 1). */
  /* a word's edges are any letter's, not only ASCII's, so "što piše" and "želim" count (ROUTER-REVIEW 13) */
  var WORK = /(?<![\p{L}\p{N}_])(make|create|build|write|code|program|generate|fix|repair|refactor|test|debug|change|add|draw|render|paint|design|animate|summari[sz]e|sum up|tl;?dr|read|fetch|scrape|extract|convert|port|need|want|set up|setup|sort|zip|install|run|compile|automate|napravi|napiši|napisi|izradi|kreiraj|isprogramiraj|programiraj|popravi|testiraj|nacrtaj|animiraj|dodaj|promijeni|složi|slozi|instaliraj|pokreni|sažmi|sazmi|pročitaj|procitaj|izvuci|prevedi|treba mi|trebam|hoću|hocu|želim|zelim)(?![\p{L}\p{N}_])/iu;
  var SMALL = /^(hi|hello|hey|yo|thanks( a lot| so much| again)?|thank you( so much| very much)?|thx|ty|ok|okay|ok cool|okay cool|got it|sounds good|no problem|np|lol|haha+|hehe+|cool|nice|great|bye|good (morning|night|evening|afternoon)|how are you|bok|hej|hvala|hvala ti|pozdrav|dobro jutro|dobar dan|dobra večer|laku noć|može|moze|super|kako si|hvala puno|hvala lijepa|fala)( aurora)?[\s!.?,]*$/i;
  var ASK = /^((and|but|so|also|ok|okay|i|a|ali|pa|onda)[\s,]+)?(what|what's|whats|why|how|who|when|where|which|is|are|was|does|do|did|should|explain|define|tell me about|što|sto|šta|sta|zašto|zasto|kako|tko|gdje|kada|kad|koji|koja|koje|je li|jel|objasni|reci mi)\b/i;
  /* every expression here takes a time that grows with the text's length and no faster: a pasted log of 60,000 characters once held
     the page for seconds. So a host has the sizes of a real one, and nothing starts with an open run (\S+, \s* over lines) */
  var LINK = /https?:\/\/\S+|\b(?:www\.)?[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){0,8}\.(?:com|org|net|io|dev|app|hr|eu|de|uk|co|gov|edu|info|me|ai)(?:\/\S*)?/gi;
  var WEBASK = /(?<![\p{L}\p{N}_])(read|summari[sz]e|summary|sum (it )?up|tl;?dr|gist|key (points|takeaways)|takeaways|extract|compare what|what does .{0,40} say|what'?s (on|in)|check|open|fetch|scrape|download|translate|pročitaj|procitaj|sažmi|sazmi|sažetak|sazetak|izvuci|što piše|sto pise|usporedi|prevedi|otvori|preuzmi)(?![\p{L}\p{N}_])/iu;
  var CODEISH = /[;{}]|\w\([^)]{0,400}\)|\w\s*=\s*\S/;
  /* a JS runtime message and a member chain (a.b.c, a?.b, a[0]) of code; edges by letters so Croatian text around them counts */
  var JSMSG = /(?<![\p{L}\p{N}_])(is not a function|is not defined|cannot read propert(?:y|ies)|cannot set propert(?:y|ies)|undefined is not|null is not|is not a constructor|is not iterable|has no method|is not an object)(?![\p{L}\p{N}_])/iu;
  var MEMBER = /(?<![\p{L}\p{N}_$.\/])[A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*){2,}|(?<![\p{L}\p{N}_$.\/])[A-Za-z_$][\w$]*(?:\?\.[A-Za-z_$]|\[[\w$'"])/u;
  function wantsWork(text) { var t = String(text || ""); return WORK.test(t) || /https?:\/\/|(^|\s)(~\/|\/sdcard\/|\/storage\/)|Traceback|\bapk\b/i.test(t); }
  /* thanks, a laugh, or only emoji ("👍") wake nothing either (ROUTER-REVIEW 15) */
  function smalltalk(t) { return t.length <= 40 && (SMALL.test(t) || /^[\p{Extended_Pictographic}\u200d\ufe0f\s!.]+$/u.test(t)); }
  function plainQuestion(t) { return ASK.test(t) && !WORK.test(t) && !CODEISH.test(t); } /* a question that holds code is not plain (ROUTER-REVIEW 14) */
  function noLinks(t) { return String(t).replace(LINK, " ").replace(/\s+/g, " ").trim(); }
  /* a pasted error, one line or many: the Fixer's whole purpose (ROUTER-REVIEW 2) */
  function pastedError(t) {
    if (/Traceback \(most recent call last\)|^[^\S\n]*at \S+\(.*:\d+(:\d+)?\)|^[^\S\n]*File "[^"\n]+", line \d+|\S\.\w+:\d+(:\d+)?:\s*(fatal )?error\b|\berror(\[E\d+\]| TS\d+):/m.test(t)) return true;
    if (/\b[A-Z][A-Za-z]*(Error|Exception)\b/.test(t) && (/\b[A-Z][A-Za-z]*(Error|Exception)\b\s*[:(]/.test(t) || /\b(throws?|threw|raises?|raised|got|getting|gives?|baca|dobivam|dobijem|javlja)\s+(an?\s+)?[A-Z][A-Za-z]*(Error|Exception)\b/i.test(t) || /\n/.test(t) || CODEISH.test(t))) return true;
    /* the shell's own line, pasted alone: "Segmentation fault (core dumped)" */
    if (/^[^\S\n]*(segmentation fault|bus error|aborted|illegal instruction)( \(core dumped\))?[^\S\n]*$/im.test(t) || /\(core dumped\)/i.test(t)) return true;
    /* JS runtime messages with the code they came from: a call, an assignment, or a member chain such as user.profile.name
       (ROUTER-REVIEW 14); the message alone ("what is undefined is not a function") stays a question */
    if (JSMSG.test(t) && (CODEISH.test(t) || MEMBER.test(noLinks(t)))) return true;
    return /\b(segmentation fault|segfault|core dumped|undefined reference|bus error|stack smashing)\b/i.test(t) && (CODEISH.test(t) || /\n/.test(t) || /\b(when i run|while running|kad pokrenem|kada pokrenem)\b/i.test(t));
  }
  var EDGE = function (words) { return new RegExp("(?<![\\p{L}\\p{N}_])(?:" + words + ")(?![\\p{L}\\p{N}_])", "iu"); };
  var APP = EDGE("apks?|android apps?|android app\\w*|android aplikacij\\p{L}*|aplikacij\\p{L}* za (?:android|mobitel)|apps? (?:for|za) android|phone apps?|mobile apps?|android widget\\w*|widget (?:for|za) android|the app i made|my apks?");
  var MINE = EDGE("my (?:android )?apps?|my apks?|the app i made|test\\w*|install\\w*|fix\\w*|debug\\w*|crash\\w*|freez\\w*|sign\\w*|moj\\p{L}* (?:apk|aplikacij\\p{L}*)|moju aplikacij\\p{L}*|testiraj\\p{L}*|instaliraj\\p{L}*|popravi\\p{L}*|ruši\\p{L}*|rusi\\p{L}*");
  var MAKE = EDGE("make|build|create|write|code|generate|i want|i need|napravi|izradi|kreiraj|složi|slozi|napiši|napisi|treba mi|trebam|hoću|hocu|želim|zelim");
  var PARTS = EDGE("hals?|hidl|aidl hal|vintf|vts|kernel\\w*|kernela|kernelu|driver\\w*|drajver\\p{L}*|device ?trees?|device tree-\\p{L}*|dts\\w*|dtbo?|selinux|sepolicy|audit2allow|avc denied|init(?:\\.rc| ?rc| service| servis\\p{L}*| script)|from init|boot\\.img|boot image\\w*|vendor_boot|init_boot|ramdisk");
  var ART = EDGE("draw\\w*|paint\\w*|icons?|logos?|picture\\w*|images?|illustrat\\w*|nacrtaj\\p{L}*|ikon\\p{L}*|slik\\p{L}*");
  var ONPHONE = EDGE("this (?:phone|device)|my (?:phone|device)|on the (?:phone|device)|na (?:ovom |mom )?mobitel\\p{L}*|na uređaju|ovaj mobitel|ovog mobitela");
  function rules(text) {
    var t = String(text || "");
    /* a folder of the owner's: ~/, /sdcard/, /storage/, or ./name/… ; "./app" alone only beside a work verb ("explain ./configure" is a question; ROUTER-REVIEW 4) */
    if (/(^|\s)(~\/|\/sdcard\/|\/storage\/emulated\/)\S+|(^|\s)\.\/[\w.-]+\/\S*/.test(t) || (/(^|\s)\.\/[\w.-]+/.test(t) && WORK.test(t))) return { route: "coder", why: "it names a project folder" };
    if (pastedError(t)) return { route: "fixer", why: "it holds code with its error" };
    /* "draw a diagram of how wifi works" holds a question's words and still asks for a drawing */
    if (/^\s*(please\s+|molim te\s+)?(draw|sketch|nacrtaj|skiciraj)\b[\s\S]*\b(diagram|dijagram|flow ?chart|mind ?map)/i.test(t)) return { route: "media", why: "it asks for a drawing" };
    /* a link is NullCloud's only when the rest asks to read it; a link given as a reference goes with the request (ROUTER-REVIEW 3) */
    LINK.lastIndex = 0;
    if (LINK.test(t)) { LINK.lastIndex = 0; var rest = noLinks(t); if (WEBASK.test(rest) || (rest.match(/[\p{L}\p{N}]{2,}/gu) || []).length < 3) return { route: "web", why: "it asks to read a page" }; }
    /* an APK is the Lab's when it is to be made, built, tested or installed ("draw an icon for my apk" is Media's) */
    /* an Android app is an app's own code, not Labs' (Labs works on Android's own parts, 48a379cf): an existing one to
       test, install or fix is the Coder's; one to make is the code generator's. Word edges by letters (the u flag), so
       Croatian words that start or end with č, ć, š, ž or đ count (ROUTER-REVIEW 13). */
    if (APP.test(t) && !ART.test(t)) {
      if (MINE.test(t)) return { route: "coder", why: "it is your Android app: testing, installing or fixing it is work on its code" };
      if (MAKE.test(t)) return { route: "codegen", why: "a new Android app is an app to write" };
    }
    /* Android's own parts (a HAL, the kernel, a driver, a device tree, SELinux, init, a boot image) are Labs' by rule;
       a plain question about one ("what is a HAL") stays a question unless it is about this phone */
    if (PARTS.test(t) && (!plainQuestion(t) || ONPHONE.test(t))) return { route: "lab", why: "it is about Android's own parts" };
    return null;
  }

  /* ---- 3: meaning, through Core's embedding model */
  function hash(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }
  function norm(v) { var n = 0, i; for (i = 0; i < v.length; i++) n += v[i] * v[i]; n = Math.sqrt(n) || 1; var o = new Float32Array(v.length); for (i = 0; i < v.length; i++) o[i] = v[i] / n; return o; }
  function pack(v) { var b = ""; for (var i = 0; i < v.length; i++) b += String.fromCharCode((Math.max(-127, Math.min(127, Math.round(v[i] * 127))) + 256) & 255); return W.btoa(b); }
  function unpack(s) { var b = W.atob(s), o = new Float32Array(b.length); for (var i = 0; i < b.length; i++) { var x = b.charCodeAt(i); o[i] = (x > 127 ? x - 256 : x) / 127; } return o; }
  function embed(texts) {
    return W.MeridianEngines.model("embed", { input: texts }, 60, { from: "aurora", path: "/v1/embeddings", prefix: "rt", steps: false }).then(function (r) {
      if (!r.ok) return null;
      try { var d = JSON.parse(r.text).data; return Array.isArray(d) && d.length === texts.length ? d.map(function (x) { return norm(x.embedding); }) : null; } catch (e) { return null; }
    });
  }
  /* the built-in examples' vectors, keyed by those examples only; a learned example is embedded once, when first needed, and
     kept beside them, so one correction costs one embedding, not all 384 again (ROUTER-REVIEW 5) */
  var cache = null, lvec = null, LVEC_KEY = "meridian-route-learned-vectors-v1";
  function base() {
    var ex = [];
    Object.keys(EXAMPLES).forEach(function (r) { EXAMPLES[r].forEach(function (t) { ex.push({ t: t, r: r }); }); });
    var key = hash(ex.map(function (x) { return x.r + ":" + x.t; }).join("\n"));
    if (cache && cache.key === key) return Promise.resolve(cache);
    try { var s = JSON.parse(W.localStorage.getItem(VEC_KEY) || "null"); if (s && s.key === key && s.v.length === ex.length) { cache = { key: key, ex: ex, v: s.v.map(unpack) }; return Promise.resolve(cache); } } catch (e) { }
    return batches(ex.map(function (x) { return x.t; })).then(function (out) {
      if (!out) return null;
      cache = { key: key, ex: ex, v: out };
      try { W.localStorage.setItem(VEC_KEY, JSON.stringify({ key: key, v: out.map(pack) })); } catch (e) { }
      return cache;
    });
  }
  function batches(texts) {
    var out = [], p = Promise.resolve(true);
    for (var i = 0; i < texts.length; i += 32) (function (part) {
      p = p.then(function (go) { if (!go) return false; return embed(part).then(function (v) { if (!v) return false; out = out.concat(v); return true; }); });
    })(texts.slice(i, i + 32));
    return p.then(function (ok) { return ok ? out : null; });
  }
  function vectors() {
    return base().then(function (set) {
      if (!set) return null;
      if (!lvec) { lvec = {}; try { var s = JSON.parse(W.localStorage.getItem(LVEC_KEY) || "{}"); Object.keys(s).forEach(function (k) { lvec[k] = unpack(s[k]); }); } catch (e) { } }
      var l = learned(), miss = l.filter(function (x) { return !lvec[x.t]; }).map(function (x) { return x.t; });
      var fill = miss.length ? batches(miss).then(function (v) {
        if (!v) return false;
        miss.forEach(function (t, i) { lvec[t] = v[i]; });
        var keep = {}; l.forEach(function (x) { if (lvec[x.t]) keep[x.t] = pack(lvec[x.t]); });
        try { W.localStorage.setItem(LVEC_KEY, JSON.stringify(keep)); } catch (e) { }
        return true;
      }) : Promise.resolve(true);
      return fill.then(function () {
        var ex = set.ex.slice(), v = set.v.slice();
        l.forEach(function (x) { if (lvec[x.t]) { ex.push(x); v.push(lvec[x.t]); } });
        return { key: set.key, ex: ex, v: v };
      });
    });
  }
  /* each route's score: the mean of its two nearest examples; the winner, and how far ahead of the next */
  function score(q, set) {
    var by = {};
    set.v.forEach(function (v, i) { var s = 0; for (var k = 0; k < v.length; k++) s += v[k] * q[k]; var r = set.ex[i].r; (by[r] = by[r] || []).push(s); });
    var rows = Object.keys(by).map(function (r) { var a = by[r].sort(function (x, y) { return y - x; }); return { r: r, s: a.length > 1 ? (a[0] + a[1]) / 2 : a[0] }; }).sort(function (x, y) { return y.s - x.s; });
    return { route: rows[0].r, score: rows[0].s, second: rows[1] ? rows[1].r : "", margin: rows[1] ? rows[0].s - rows[1].s : 1 };
  }
  /* offline: shared words with the examples (no model), a guess */
  function words(text) {
    var tok = function (s) { return String(s).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []; }, q = tok(text), qs = {};
    q.forEach(function (w) { qs[w] = 1; });
    var by = {};
    examples().forEach(function (x) { var t = tok(x.t), hit = t.filter(function (w) { return qs[w]; }).length; if (!hit) return; var s = hit / Math.sqrt(t.length * Math.max(1, q.length)); by[x.r] = Math.max(by[x.r] || 0, s); });
    var rows = Object.keys(by).map(function (r) { return { r: r, s: by[r] }; }).sort(function (a, b) { return b.s - a.s; });
    return rows.length ? { route: rows[0].r, score: rows[0].s, second: rows[1] ? rows[1].r : "", margin: rows[1] ? rows[0].s - rows[1].s : rows[0].s } : null;
  }
  /* ---- 4: the model, only for what meaning cannot tell, held to the route names */
  function askModel(text) {
    var ids = Object.keys(ROUTES), sys = "Pick the one place this request belongs. Reply with one word only:\n" + ids.map(function (r) { return r + ": " + ROUTES[r].what; }).join("\n");
    return W.MeridianEngines.model("agent", { messages: [{ role: "system", content: sys }, { role: "user", content: String(text).slice(0, 2000) }], temperature: 0, max_tokens: 8,
      grammar: "root ::= " + ids.map(function (r) { return '"' + r + '"'; }).join(" | ") }, 60, { from: "aurora", prefix: "rt", steps: false }).then(function (r) {
      var w = r.words.trim().toLowerCase();
      return ROUTES[w] ? w : null;
    });
  }

  function answer(route, by, extra) {
    var o = Object.assign({ route: route, name: ROUTES[route].name, by: by, score: null, margin: null, second: "", why: "" }, extra || {});
    o.why = o.why || (by === "embed" ? "it means much the same as what " + ROUTES[route].name + " does" : by === "model" ? "the model chose it" : by === "words" ? "a guess from its words (Core is not reachable)" : "");
    return o;
  }
  function query(t) { return CFG.instruct ? "Instruct: " + CFG.instruct + "\nQuery: " + t : t; }
  function pick(text, opts) {
    opts = opts || {};
    var t = String(text || "").trim();
    if (opts.route && ROUTES[opts.route]) return Promise.resolve(answer(opts.route, "verb", { why: "you chose it" }));
    if (!t) return Promise.resolve(answer("chat", "default"));
    if (smalltalk(t)) return Promise.resolve(answer("chat", "rule", { why: "small talk" }));
    var rl = rules(t); if (rl) return Promise.resolve(answer(rl.route, "rule", { why: rl.why }));
    /* a link given as a reference: the rest of the request decides, the link goes along in the text */
    var q0 = noLinks(t) || t;
    if (plainQuestion(q0)) return Promise.resolve(answer("chat", "default", { why: "a plain question" }));
    return Promise.resolve(embed([query(q0)])).then(function (q) {
      if (!q) { var g = words(q0); return g ? answer(g.route, "words", g) : answer("chat", "default", { why: "nothing to go on" }); }
      return vectors().then(function (set) {
        if (!set) { var g2 = words(q0); return g2 ? answer(g2.route, "words", g2) : answer("chat", "default"); }
        var s = score(q[0], set);
        if (s.score >= CFG.threshold && s.margin >= CFG.margin) return answer(s.route, "embed", s);
        return askModel(t).then(function (m) { return m ? answer(m, "model", { score: s.score, margin: s.margin, second: s.route }) : answer(s.route, "embed", Object.assign({}, s, { why: "the closest, but not by much" })); });
      });
    });
  }

  /* to the engine's page, filled in: the owner checks it and starts it there (nothing runs from here) */
  function go(route, text) {
    var R = ROUTES[route]; if (!R) return { ok: false, why: "no such place: " + route };
    var Dk = W.MeridianPage && MeridianPage.need ? MeridianPage.need("shell.deck") : null;
    if (route === "chat" && Dk && Dk.ask) { try { Dk.ask(String(text)); return { ok: true }; } catch (e) { } }
    var msg = { kind: "route-task", route: route, text: String(text).slice(0, 8000), from: W.MeridianBus && MeridianBus.me ? MeridianBus.me() : "", ts: Date.now() }, sent = false;
    try { if (W.MeridianBus && MeridianBus.send) sent = (MeridianBus.send("cmd." + R.app, msg) || {}).ok !== false; } catch (e) { }
    if (!sent) try { if (W.MeridianData && MeridianData.send) sent = JSON.parse(MeridianData.send("cmd." + R.app, JSON.stringify(msg)) || "{}").ok !== false; } catch (e) { }
    try { if (Dk && Dk.go) Dk.go(R.app, R.page); } catch (e) { }
    /* fills: the page puts the text in its own box; the Lab has no box for a typed request yet, so it is only opened */
    return sent ? { ok: true, fills: R.fills !== false } : { ok: false, why: "Core did not take it: open " + R.name + " and paste it" };
  }

  W.MeridianDoor = { pick: pick, wantsWork: wantsWork, go: go, learn: learn, ROUTES: ROUTES, VERBS: VERBS, EXAMPLES: EXAMPLES,
    /* the thresholds, set from the held-out sentences (tools/bench/router), not guessed */
    tune: function (threshold, margin, instruct) { if (threshold > 0 && threshold < 1) CFG.threshold = threshold; if (margin >= 0 && margin < 1) CFG.margin = margin; if (typeof instruct === "string") CFG.instruct = instruct; return Object.assign({}, CFG); },
    get THRESHOLD() { return CFG.threshold; }, get MARGIN() { return CFG.margin; }, _reset: function () { cache = null; lvec = null; },
    /* test hook only (voice/aurora/test/doortest.js): _examples(set) routes the next picks by a small fixed set, so the
       routing checks do not depend on the live examples' exact words; _examples(null) puts the live EXAMPLES back */
    _examples: (function (live) { return function (set) { EXAMPLES = set || live; cache = null; lvec = null; return EXAMPLES; }; })(EXAMPLES), _vectors: vectors, _rules: rules, _words: words, _score: score, _smalltalk: smalltalk, _plainQuestion: plainQuestion, _pastedError: pastedError, _noLinks: noLinks };
})(typeof window !== "undefined" ? window : globalThis);
