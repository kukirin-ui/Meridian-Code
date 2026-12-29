# Meridian Chat

## What Chat does
Chat runs the family's local language models (llama.cpp in Termux) and is where you talk to them. It owns the model servers
8080 (main, with its adapters), 8081 (helper) and 8082 (judge); other apps use them through Core. A model server
starts when you load a model or send a message, not by opening Chat. Online models are switched off in this release: Chat refuses every request to one, and a key you saved
stays on the phone, unused.

## Chat's menu
The menu on the left has these groups. Models: Tweaks (the models on this phone, their settings and AutoTune), Model Lab (speed
and tests per model) and Online (BYOK), which is switched off in this release. Workspace: Projects, Instructions, Memory,
Files, Storage (Termux's own files), Adapters and the Prompt library. Connectors: GitHub, Hugging Face and Web search; public
repositories and public models work without a token. Plugins: Recipes, the Recipe pack, the Shared library (what the family
learned) and Skills. App: Phone cluster, Guide, What it does and About. The gear at the top opens Settings. The + button beside the
message adds an image, a file or .zip, something From Files, a Prompt, or searches the web.
<!-- covers: sheets -->

## Local models (Tweaks)
Tweaks is where the models on this phone are: each with its name, size and whether it runs now, the files in Termux's models
folder, and Hugging Face for new ones. The Fit check says which of your models fits this phone now (memory and heat). A model
too big for the free memory is the most common reason Android stops a long answer. Which model each port runs is also in
Core › Models. Ports begins with the models drawn: Memory (what each one holds) and Speed (every answer, in tokens a second). Heat
Guard is one for all five apps and set in Core; Tweaks › Guard shows its rule and opens it.

## Lessons, skills and the knowledge pack
The Shared library keeps what the family learned. Skills shows the skill branches and sub-branches. The Recipe pack is the
cards that come with Meridian; search by meaning over them runs in Termux (the embedding model and the search index), plain
word search always works.

## When Chat does not answer
If a family app says Chat's model server was not running, open Chat: it starts the server by itself. If answers stop half-way
on long work, close heavy apps (games, the camera) or pick a smaller model with the Fit check. If Chat cannot reach Termux, connect it once
(Connect Termux) and check that Termux is from GitHub or F-Droid, not from Google Play.
