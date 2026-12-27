# Capabilities

What Meridian can do, by app and engine. Each line names the station or stations that do it. Made from
`tools/capabilities/capabilities.json` (`python3 tools/gen/capabilities.py`); `tools/check/check.py` fails when this file
is stale or a station named here is missing or not built. Proof on the phone comes from Self-Test, not from this list.

## Core and the Governor

- **Long work survives the apps**: Termux jobs, the helper's shell and model requests run in Core, so closing an app does not kill the work. (`core/work`, `phone/termux-jobs`)
- **The Governor**: Every heavy job asks for RAM, cores, the GPU, the microphone and the network, and gets yes, wait or no, each with a reason; heat and a low battery hold heavy work back. (`hardware/memory-guard`)
- **Does the model fit**: Says whether a model, with its settings, fits this phone now: FIT, TIGHT, NO_FIT or UNKNOWN. (`engine/fit`)
- **Model routing**: Picks the model port for each job by its table, health and load; apps never pick a port. Once the running models were judged at a kind of job (tests, the Sandbox, the renderer), the better proven one goes first and says why, for example "14 of 18 code jobs passed"; the model you locked always wins, and nothing is loaded or stopped for it. (`engine/router`, `engine/port-health`)
- **Model ports**: Starts and stops each model server from its own preset; some stay on, others start when a job needs them, and an idle one sleeps after the minutes you set. Every engine sees which model runs on each port and why one did not start, in one plain sentence. (`engine/start-port`, `engine/stop-port`, `engine/port-preset`, `engine/residency-manager`)
- **Measured settings**: Measures a port's preset on this phone and hands the best three settings to Core's knowledge; predicts a model's speed before it loads. (`engine/bench-runner`, `engine/proven-settings`, `engine/speed-predictor`)
- **Health and the Board**: One list of everything that is wrong, each with why it matters and its repair, from probes that look at the phone itself. (`care/health`, `care/pulse`)
- **Self-care**: Restarts a part that dies, by its rule, and runs upkeep when the phone can spare it (heat, battery, charging, a game in front). (`care/supervisor`, `care/maintenance`, `care/survival`)
- **History**: Every trust decision and every change on the Board is kept in a sealed, chained ledger and a journal on the phone. (`core/ledger`)
- **Shell rights without root**: Core pairs once with the phone's own wireless debugging and starts a helper with shell rights for the family's fixed scripts. (`phone/elevation`)
- **Secrets**: Online provider keys are stored encrypted, and one set of secret rules keeps keys out of what is learned and backed up. (`core/secrets`)
- **Translator**: Croatian to English and back on the phone, with code and commands kept out; nothing it translates is stored. It comes switched off: tell Aurora to turn on the translator, and Core fetches its pack (about 30 MB, once). It can get a detail wrong. (`lang/translate`)
- **Phone to phone**: Two Cores can pair over the local network, and a model job this phone cannot answer can run on the other one (both opt-in). (`peer/mesh`)
- **Native confirmations**: A tap opens a 10-minute window for its scope only (ports, elevation, setup, Termux jobs, file writes); the same request is asked once and the window can be revoked. (`front/shell`)
- **Parallel run grant**: When you start the Auto feed without Core, one native question grants its fixed Sandbox job shapes for up to 10 hours or until Stop. (`front/shell`, `fixer/sandbox`)
- **An engine answers from another app**: A question for an engine an app does not have goes through Core: Core answers it (knowledge, the reading of a program's error) or hands it to Parallel (repair, the Coder, Code on request, the Forge). When Parallel is closed, Core starts its engines without its screen; the Coder then asks for each change by a notification with Allow and Don't allow. Stop and the time limit reach the other app, and secrets stay in the app that asks. (`bus/ports`, `kernel/page`, `core/work`, `core/fixer`)
- **Online access for an agent**: Core › Assistants › Online access: while it is on, an online agent (Claude, ChatGPT or another with MCP) can use Meridian's tools through a tunnel with a new address each time. The owner lets each agent in by a number, reading is free, and anything that runs or changes waits for his Allow. It shuts by itself after the hours he chose or when the internet switch goes off. (`peer/online`)

## Mind and knowledge

- **The Mind**: One store for the family's knowledge on the phone, searched by its words, each record with its evidence label. Core › Knowledge lists what it has learned, newest first and by kind, and exports all of it, with its full text, to Download/Meridian/meridian-learned.md. (`library/mind`)
- **Evidence labels**: Every record is UNVERIFIED, INFERRED, SOURCE, OBSERVED or VERIFIED, and only Core's own evidence raises it. (`kernel/trust`)
- **The fix library**: Proven fixes and failed lessons are kept once and found again by their error. (`library/fixes`, `fixer/fingerprint`)
- **Knowledge pack**: About 3,500 built-in cards, and the right one to three of them go with each question, sized to the model. (`library/pack`, `library/model-context`)
- **Search by words**: Field-weighted search that understands Croatian word forms and letters as well as English. (`library/search`, `library/query`, `library/words`)
- **Search by meaning**: Finds what Meridian knows by its words, in English or Croatian, and by its meaning; a reranker reads the best of both. Chat, Aurora, the Fixer, the Coder, Media and NullCloud all ask the same search. (`engine/search-index`, `ports/8084`, `ports/8085`, `ports/8086`, `library/pack`, `library/search`, `library/model-context`)
- **The search tunes itself**: While the phone charges and rests, Core asks its own search 174 known questions and sets how strict it is for the models you use; Self-Test shows how many it got right. (`library/model-context`, `engine/router`, `care/maintenance`)
- **The Fixer and the Coder tune themselves**: They learn from what passed in the Sandbox or your project's own check how each of your models should be asked (how daring, and with the failed tries shown or from a clean start), which model to ask first for each kind of failure, and which knowledge cards really helped. (`library/mind`, `fixer/flow`, `fixer/autofeed`, `agent/coder`)
- **Learned cards**: Cards the apps learn in use are checked before they are kept: complete, no secrets, every answer word for word in its source. (`library/learned`, `library/learn-gate`)
- **Training data**: Every day, verified work (never your own words) becomes training data for the owner's models, merged in Termux. (`library/learn-export`, `library/learn-merge`)
- **Always current**: On every update the release history and Aurora's manual become cards in the Mind. (`library/refresh`)
- **Shared to every app**: The most used knowledge is mapped read-only into every family app. (`library/mirror`)
- **Career Library**: Profession and competency packages, checked for sources and prerequisites, given to the engines as guidance. (`library/career`)
- **Career source trust**: A SOURCE claim needs a valid URL, a read date and the supporting section; without them the competency is shown as UNVERIFIED. (`library/career`)

## Aurora and the front door

- **Voice on the phone**: Aurora speaks, listens and wakes on her name with models that run on the phone, for every family app. (`voice/aurora`, `voice/speak`, `voice/ears`, `voice/wake`)
- **Learns how you speak**: Aurora learns how you speak, on the phone. (`voice/aurora`, `kernel/rust`)
- **The front door**: A request goes to the engine that does it: Coder, code generator, Fixer, Labs, Media, NullCloud, Forge or Chat. (`voice/aurora`)
- **Cheapest first**: Fixed rules first and meaning only when they cannot tell; small talk and plain questions wake no model. (`voice/aurora`)
- **Errors and links**: A pasted error goes to the Fixer; a link goes to NullCloud only when you ask for it to be read. (`voice/aurora`)
- **Corrections**: When you send a request somewhere else, the next one like it goes there too, in every app. (`voice/aurora`)
- **Filled in, never run**: The receiving page is opened with your request filled in; nothing runs until you start it. (`voice/aurora`, `lab/lab`)
- **Aurora and Voice studio in Core**: Aurora's conversational window and Voice studio open inside Meridian Core too, talking directly to Core through MeridianCore with no cross-app bus roundtrip. (`front/core`, `voice/aurora`, `voice/speak`)
- **Aurora leads work through several engines**: One request, typed or spoken, becomes up to six steps in different engines (read this page, then draw a diagram of it); she shows the steps first when they change something or take long, checks each one, stops when one fails, and says what was done, what was checked and what was not. (`voice/aurora`, `kernel/page`, `front/steps`)
- **Ask how the phone is, or have something done on it**: Battery, temperature, memory, processor, graphics, network, storage and apps in plain words, with unreadable values said to be unreadable; and by your word: free memory, switch the internet, Wi-Fi, mobile data, airplane mode or battery saver, open an app or Android's settings. (`hardware/system`, `phone/device-actions`, `hardware/task-killer`, `voice/aurora`)
- **Health in plain words, in every app**: What is late, off or failed and the one thing to do about it; an engine that did not answer is an entry in Health until it answers again. (`care/health`, `care/maintenance`, `voice/aurora`)
- **Self-Test from every app, engines included**: Quick or Full can be started, followed and stopped from any app (Core asks you first), the result is told when it ends, and every engine is asked something real, so a disconnected one is found. (`update/setup`, `voice/aurora`)

## Fixer

- **Diagnose**: Reads a failure, its error and its code, and says what failed and where, with evidence. (`fixer/flow`, `fixer/evidence`, `fixer/families`)
- **Errors in 12 languages**: Understands error text and code in twelve programming languages. (`fixer/error-facts`, `fixer/program`)
- **Where the fault is**: Ranks the lines most likely at fault from the error and from passing and failing runs. (`fixer/localize`, `fixer/sbfl`)
- **Reasoning without a model**: Gives the likeliest explanations of a failure with probabilities, and the one check that tells them apart. (`core/reasoner`, `fixer/mbd`, `fixer/hitting-sets`, `fixer/isisnot`)
- **Proven repair**: Tries candidate fixes in a real sandbox run and keeps only the one the run proves. (`fixer/template-repair`, `fixer/templates`, `fixer/sandbox`)
- **The library beside your work in Parallel**: A failed command in the Console, its fix sheet and a job on the Plan page show the library's cards for it, and the offline model gets the same knowledge. (`front/parallel`, `library/pack`)
- **Fixes found again**: A failure seen before finds the fix that worked, without a model. (`fixer/struct`, `fixer/fingerprint`, `core/fixer`)
- **Rules from fixes**: Two proven fixes become one general rule, kept only when the regression guard accepts it. (`kernel/unify`, `core/fixer`)
- **Code analysers**: Runs the analysers installed in Termux (compilers, linters, ESLint 8 and 9) without changing the project. (`fixer/diag-tools`)
- **Reproduce and Recipes**: Keeps a failure as a package that runs again, asks the model for its likely cause with what the library knows about it, and turns what worked into a recipe safe to run again. (`fixer/repro`, `fixer/recipes`)
- **Overnight feed**: Generates errors and feeds them to Diagnose, and every proven fix becomes a card. (`fixer/autofeed`)
- **Audit trail**: Every fix attempt is kept with its evidence, so a replay shows what was tried and why. (`fixer/audit`)
- **One repair for everyone**: Files that fail go in, and out come the fixed files, the difference, every step and the real run's verdict; or only the diagnosis: what failed, where to look, the likely causes and the steps to take. Code on request and the Forge use this same Fixer. (`fixer/autofeed`, `fixer/flow`, `fixer/template-repair`)

## Coder

- **Work on a project**: Edits a project folder in Termux like a coding agent: it gathers, plans, edits and checks. (`agent/coder`)
- **Safe edits**: A small model's change goes in even when it did not copy your code exactly, and only the change itself: a number or a line it got wrong stays as it was in your file. What is unclear is refused. (`agent/coder`)
- **Reads the whole project**: Without a model, for a project of any size: a map, who defines and who uses a name, what a change touches, and what your own files say about an error. The Coder, the Fixer, Diagnose, the Debugger, Android Lab and Media's diagrams all read through it. (`agent/look`, `agent/coder`, `fixer/autofeed`, `lab/android`)
- **Fails first**: Makes a small program that shows the problem before changing anything, and that program judges the change. (`agent/coder`)
- **Asks before it acts**: Every edit and command waits for your yes unless you allow more, and Stop really stops the work in Termux. (`agent/coder`, `fixer/sandbox`)
- **Undo**: Every change can be put back, one at a time or all at once. (`agent/coder`)
- **Proven cards**: A change the project's own check proves becomes a card and a fix in the library; an unproven run teaches nothing. (`agent/coder`, `library/fixes`)
- **Reverse engineering**: Reads a compiled program's header, libraries and functions, and turns an APK, JAR or DEX back into Java source after asking. (`agent/coder`)
- **Write new**: Makes a new program from one sentence, checks it and saves it to Termux. (`fixer/code`)
- **Forge**: From one sentence to a tested, reviewed, packaged product, every stage with its evidence. (`fixer/code`)
- **The right model for each message**: Before any model sees a message, Meridian weighs how hard it is: an easy one goes to the small model, a hard one to the strong one. When the answer is none (empty, "I don't know", going round in circles), a bigger model takes over, in Chat, with Aurora and in NullCloud. (`engine/router`, `engine/answer`, `core/work`)
- **Rescue**: When the answering model fails a job, a stronger model is asked, and the rescue is kept as a lesson. (`agent/rescue`)
- **Coder fix cards**: A proven change records the real fix (later changes preferred, new files skipped) so the library gets the actual repair. (`agent/coder`)

## Media

- **Make a picture**: Turns a request into a scene and paints it: a picture, frames, a lit solid, an SVG or a sound. (`media/stage`, `media/render`)
- **Same scene, same picture**: The painter draws only what the scene names, and the same scene always gives the same picture. (`media/render`)
- **Checked against your words**: A first check of the result against the colours, shapes, tone and frames named in the request (English words). (`media/render`)
- **Safe model code**: Model code that asks for the network or the system is refused before it runs. (`media/stage`)
- **What Meridian does**: One readable list in every app: what goes on now, who asked whom and what came of it, and the eleven things Meridian can do with one word how each stands; a tap says what is out and why and opens its page. (`front/shell`)
- **The guide**: Asks what you want to get done and what you are (from the Career Library), leads you there step by step across the apps, explains each app and lists what Aurora understands; a tap says it. (`front/shell`, `library/career`)
- **The way of the work**: When something takes time, its way opens by itself: where the work is, what each place gave, what failed, and every other work that goes on. (`front/steps`)
- **Mermaid blocks drawn in Chat**: A Mermaid flowchart, sequence, class, state, ER, gantt or mind map in an answer is drawn on the spot, opens on the whole page, and keeps its source; one that cannot be read stays text with the reason. (`media/diagram`, `front/chat`)
- **Memory, heat and clocks drawn**: Gaming draws what holds the memory, the hottest sensors and each clock with what holds it down, live from the phone's own readings. (`front/gaming`, `media/diagram`)
- **A source's outline, and what a report stands on**: NullCloud draws a read page as its own headings, and a written report as its sections with the sources each one cites, the sentences without one and the sources nothing cites. (`front/nullcloud`, `media/diagram`)
- **The run diagram**: The Diagram button of the work steps draws any run in every app while it goes: what was tried, in which stage, how long it took, why it did not work, where it went to another engine and the try that passed; a tap shows a step's output, change and cards. (`front/steps`, `media/diagram`)
- **Diagrams of facts**: Draws a diagram of facts a station already has, in twelve layouts, to pan, pinch, share as a picture or a drawing, and copy as Mermaid text; a missing fact stays missing. A whole project folder too: which folders and files lean on which, from the Coder, from Media, or asked for in Chat. (`media/diagram`, `agent/look`)
- **Score card**: A finished run's own numbers as a picture in the Meridian theme, to share. (`media/score-card`)
- **Media scene cards**: A scene that passes the picture check is kept as a learned card, and the next task like it gets it as a worked example; a failed scene is not kept. (`media/stage`, `media/render`)
- **A picture for any app**: Chat and Aurora ask Media for a picture, an icon, an animation, a sound or a card and get it back with what was really checked; when no model could make it, that is said and no stand-in is shown. (`media/stage`, `agent/turn`)

## Labs

- **Build the apps on this phone**: Labs › Android installs the build kit from Termux's own packages (no Debian, no NDK; only android.jar from Google, after its licence), builds the five apps, checks every native library for Android's 16 KB pages, and backs the kit up to Download. sh tools/check/phone-test.sh runs every check, page test and Gradle test in Termux. (`lab/lab`, `kernel/rust`, `lang/translate`, `phone/elevation`)
- **Test Android on this phone**: One place to test Android itself: HALs, drivers, the kernel, device trees, SELinux and init. (`lab/lab`, `lab/android`)
- **Lab sessions**: Each session keeps its own jobs, runs, evidence and timeline, and cancels only its own work. (`lab/android`)
- **One answer for an Android problem**: Labs › Engineer › Look into it: from a description, a log, files or a link it opens a case, runs the checks it has, says for each finding whether it was measured, given, inferred or from the library, and names the next safe step. Nothing is built or changed. (`lab/lab`, `lab/android`)
- **What the library knows about an Android case**: Android Lab shows the library's cards for a case or a task, gives them to the Fixer with the files, and credits them when the repaired build passes twice. (`lab/android`, `library/pack`)
- **Android parts generator**: Writes, repairs and builds Android parts the way real phones are built (a HAL stack and more), with practice cases that carry faults. (`lab/lab`)
- **Virtual Android on GitHub**: Boots and tests a virtual Android phone, and builds the Android kernel for this phone's branch, on a GitHub runner. (`lab/labs-runner`)
- **A VM on the phone**: Checks whether this phone runs a virtual machine through Android's own framework, and boots a small Linux in it. (`lab/vm`)
- **Sources and knowledge**: A knowledge tree and a library of sources for Android work. (`lab/lab`)

## Setup

- **Termux in one tap**: Installs Termux and Termux:API, each checked against the SHA-256 its release publishes; Android's install screen opens again when you come back to Core (or with Open Android's installer), and an add-on from another source that blocks it is named, with a button to remove it. (`update/setup`)
- **Connect Termux in one tap**: Core copies the family's one line and opens Termux; you tap, Paste, Enter, and Termux brings you back to Core, which checks the link and goes on with Setup by itself. With Core on the phone the other apps leave this to Core; without it each app does the same by itself. (`update/setup`, `phone/termux-jobs`, `front/core`, `front/shell`)
- **Packages and models**: Installs the packages and models the family needs, each named with what it is for. (`update/setup`)
- **What is really there**: The report ends with what is on the phone now, read from the phone, and goes to Download/Meridian. (`update/setup`)
- **Optional tools**: The Coder's optional tools are listed apart and never make a phone "not set up". (`update/setup`)
- **Safe updates**: An update installs only a newer version and only the bytes that were announced. (`update/release`)
- **Self-Test**: Meridian checks the whole family or a scoped subset of parts by itself, Quick (about 5 minutes) or Full (about 50; every button of the five apps is tapped once too, in practice), started from Core › Health › Self-Test or orchestrated through Aurora behind Core's confirmation dialog without Termux: Core's services and the bus, every model port (started and stopped again the normal way, with load time, speed and free RAM), the embedding port, the Library, Chat, the Fixer, the Coder, Labs (including MeridianAndroidLab.selfCheck), Media, Aurora's front door, NullCloud offline, Gaming's live readings, an app's recovery after a force-stop, and setup. The report starts with one screen per area (PASS, FAIL, BLOCKED and the slowest steps), keeps the evidence of each failure with secrets masked, says what the run made and removed, and pauses while the battery is low or the phone hot; deterministic checks decide PASS/FAIL/BLOCKED and a model may only suggest why a step failed. (`update/setup`, `phone/elevation`, `bus/ports`, `front/shell`, `front/core`)
- **Termux installation hints**: Every Termux hint names both official sources: GitHub (Core's Setup installs it) or F-Droid, never the Play Store. (`update/setup`, `front/shell`)

## NullCloud

- **Read a page**: Fetches a public HTTPS page or PDF with every address checked, and only when the internet switch allows it. (`fetch/download`, `phone/net-switch`)
- **Pages kept in parts**: Keeps fetched pages on the phone in parts to read, drop or clear. (`fetch/cache`)
- **PDF text**: Reads a PDF's text with Android's own reader. (`fetch/pdf`)
- **Research Studio**: A web pane with the fetched parts in one place; the same page reader serves Chat and Parallel. (`fetch/studio`, `fetch/fetch-page`)
- **Morning Radar**: Once a day reads public feeds about what Meridian is built on and shares each new item with every app. (`fetch/studio`)
- **Learning from pages**: A card learned from the web is kept only with its answer word for word in its source and two independent sites. (`library/learn-gate`)
- **Pages read once, also offline**: A page or PDF that an app read is kept on the phone as text with its source and date: the same page is not fetched again within an hour, and offline the kept copy answers and says so. A site's robots.txt and the internet switch are asked first. (`fetch/fetch-page`, `phone/net-switch`)

## Chat

- **Chat with a local model**: Answers with a model running on the phone, with the right knowledge cards beside each question. (`front/chat`, `ports/8080`, `library/pack`)
- **Agent with tools**: A model's turn can use tools: Termux commands, files, builds and NullCloud, each held for your yes and logged. (`agent/turn`, `agent/actions`)
- **Attachments**: Reads files you attach, within a size limit. (`phone/files`)
- **Local models only**: Chat answers with the models on this phone. Online models are switched off in this release: every request to one is refused, and a saved key stays unused. (`cloud/platforms`, `cloud/complete`, `phone/net-switch`)
- **NPU model**: Runs a LiteRT-LM chat model on the NPU, GPU or CPU, as the phone allows. (`ports/8087`)
- **Shared look**: Every app shares one shell and one theme, with credited palettes. (`front/shell`, `front/theme`, `third/themes`)
- **Link badge**: Every app's header says what it is linked to, never one Connected word: Termux and Core, each with its state (on, off, checking, not set up, no permission, not installed) and a dot; Gaming shows its one link, Core's helper. A tap connects or checks Termux. (`front/shell`, `front/parallel`, `front/gaming`)

## Gaming

- **Phone readings**: Temperatures, memory, battery, CPU clusters and network, read once in Core and shown live. (`hardware/system`, `hardware/battery`, `hardware/cpu-clusters`, `hardware/network`)
- **Bench**: CPU, GPU and memory runs with a heat stop, and a signed bench card. (`hardware/bench`)
- **Game bubble**: An overlay over a game with FPS, the kill list and a refresh guide. (`hardware/game-bubble`)
- **Game profiles**: Per game: do not disturb, game mode, FPS cap, downscale, refresh rate and what happens to the models, restored when you leave. (`hardware/profiles`)
- **Task killer**: Stops apps on your tap, never Termux, Core, the home screen, keyboards or the system UI. (`hardware/task-killer`)
- **Speed test**: Ping, download and upload, with one Stop that ends the test. (`hardware/net-speed`)

## Parallel

- **One workbench**: The Fixer, the Coder, Labs, Media and the Forge in one app. (`front/parallel`)
- **See the work happen**: Every engine's run is drawn live, step by step: green for what passed, red for what failed. One sheet in every app holds the runs and the family's log below them; a finished run can be removed, a failed one is written to the log, and the edge tab is grey when idle, the accent while work runs, amber or red on a warning or error. Work that knows how far it is, such as a model download, also draws a thin bar along the top of the screen with what it is and the percent; a tap opens its run. (`front/steps`, `front/shell`)
- **Debugger and traces**: Steps through Python, JavaScript, C and C++ programs. Where one stops it also shows who calls that place, what it uses and what the project's files say about the error, and one button gives it all to the Coder. Training traces for the owner's models are off by default. (`fixer/trace-debug`, `agent/look`)
- **Workspaces**: The world you work in changes what you edit, never where requests go. (`front/workspace-selector`)
- **Sandbox**: Generated programs run in Termux, queued by memory, with every run recorded. (`fixer/sandbox`)
