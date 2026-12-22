# Media stage

The media engine's page. Parallel opens it the way it opens the Fixer and Lab: one view, this station's page.

A task runs in the open:

1. The task. Five kinds: image, video, audio, graphics, scene3d. Words it knows: red, green, blue, white, copper, circle, square, box, sine, a tone in Hz, low, high. Anything else is not drawn.
2. The knowledge tree. The Knowledge engine (knowledge.find) gives the card text sized for the model, by words and by meaning when that search runs, with the learned cards, the graphics card that fits (its working rules) and the Career Library's competencies, 14000 characters at most; a scene that passed before is one of them. A link in the task is read first (research.read) and goes along as material. Nothing found is said.
3. One model job named media, through MeridianJobs. Core's routing picks the server. The wait is MeridianJobs' own (15 minutes). The answer may be 65536 tokens, the same cap as Code, and it stops sooner when it is done. A short task is not padded. This station never names a port, a model file or a setting.
4. The check. JavaScript is handed to Code (`MeridianCodegen.runCode`). The Sandbox loads it and runs `node main.js`. If it fails, the Fixer writes what is wrong, repairs, and runs again (three rounds). A pass is an episode, and a repair is a library card. A fail is an outcome and no card. SVG is a checker this station owns: one svg, no script, and a clean one is shown, as a picture (an `<img>`: no script runs and nothing loads from outside). Chat has no Sandbox page, so there the same rules are read on the page. Anything else is not checked, and that is said. The Sandbox still has no network wall. That is the same limit Code already has. This page does not add a second runner.
5. A SCENE in the answer, or a scene pasted as the task, goes to the renderer. The picture, the frames and the WAV are that scene. What the scene does not name is not drawn. With no scene, the stage draws from the words it knows, or from the model's DRAW line when that line is only those words, or it shows the SVG the check passed. The same words always give the same picture.

6. Repair. The renderer is the model's tool. When the model's scene cannot be painted as given (refused, nothing painted, or ops skipped), the renderer's own words go back to the model once, through the same media job, and the second scene is used only if it paints cleanly. The Repair step says what was refused and which scene was used.

The stage's own marks (red circle, a spinning box, a tone's wave) are scenes too: MeridianRender paints them, one scene a frame, so there is one PNG encoder and one painter in the family. The answer's words come from MeridianJobs.words and its ceiling from MeridianJobs.cap (meridian-jobs.js), the family's one reader and one ceiling.

The phone clock's bar (`phbar`) is on this page. Its width is the share of the steps that have finished, not a timer. Each line names the tool that was actually called and the cards that came back. A step that has not happened is not given a percent. A ready picture says that no model was asked, then that MeridianRender painted it. Sound, a grade, a codec, captions and frame rate use G-27, the video card, which already says those things. A question that matches no card uses G-36, the card for a kind the list does not name. A plain mark such as "red circle" is not given a card.

A scene may name up to 240 frames and 10 minutes of sound, cut only when it would not fit in memory. With sound plays them together. Open reads a photograph, a WAV, an mp4 and an OBJ mesh. The picker offers only those supported formats; Blender files are not advertised or read. Code that asks the network is not run.

- Kind: service · state: built · after: - · web after: fixer/audit, fixer/code, fixer/sandbox, kernel/page, library/learn-gate, diagram, render, score-card, phone/termux-jobs
## media.make

Any app gets a picture, an animation, an icon, a sound, a score card or an opened file through `MeridianEngines.ask("media", "make", ...)`; Chat's turn does. The verdict is what a check found: passed (the painter's check found the named colours, shapes, tone or frames, or the SVG is clean), failed, painted (made, but the request names nothing the check can look for), opened, or not-made with the reason. No stand-in picture is handed over. What goes back is bounded and says what was left out. The verdict goes to the cards that were in the prompt (not to a competency) and to the model that gave each answer, the repair's answer to the model that gave the repair.

The page's run and its last result belong to the station: when the app draws the page again, the answer lands on the page the owner sees.

## Model job cancellation

- Solve and Ask expose one Stop control while their Core media job is active (or while the task is waiting to start it).
- The page passes MeridianJobs `onStart`/`onEnd` callbacks and cancels only the returned job id through `MeridianJobs.cancel`. It does not create a second queue, timeout or job registry.
- A cancelled solve returns a stopped result and does not continue to checking/rendering the cancelled model response. The one optional renderer repair request uses the same shared job lifecycle.
