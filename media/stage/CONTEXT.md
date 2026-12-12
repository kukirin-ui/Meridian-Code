# Media stage

The media engine's page. Parallel opens it the way it opens the Fixer and Lab: one view, this station's page.

A task runs in the open:

1. The task. Five kinds: image, video, audio, graphics, scene3d. Words it knows: red, green, blue, white, copper, circle, square, box, sine, a tone in Hz, low, high. Anything else is not drawn.
2. The knowledge tree. MeridianKnowledge.forModelAsync gives the card text sized for the model, and uses search by meaning when that index is on. MeridianLearn.forModel adds learned cards. Nothing found is said.
3. One model job named media, through MeridianJobs. Core's routing picks the server. The wait is MeridianJobs' own (15 minutes), not a private timer. The answer may be 4096 tokens. This station never names a port, a model file or a setting.
4. The check, only for the model's code. JavaScript is `node --check` in the Sandbox: syntax, not execution. SVG is a checker this station owns, in the Sandbox: one svg, no script. A pass is MeridianMind.outcome and a MeridianLearn card; JavaScript that passed is also a Sandbox episode. A fail is an outcome and no card. Anything else is not checked, and that is said.
5. The stage. It draws from the words it knows, or from the model's DRAW line when that line is only those words, or it shows the SVG the check passed. The same words always give the same picture.

A video is four frames. A sound is the oscillator code plus one drawn cycle; Play uses that frequency. It does not read the code back.

- Kind: service · state: built · after: -