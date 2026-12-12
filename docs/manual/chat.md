# Meridian Chat

## What Chat does
Chat runs the family's local language models (llama.cpp in Termux) and is where you talk to them. It owns the model servers
8080 (main, with its adapters), 8081 (helper) and 8082 (judge); other apps use them through Core. It starts its model server
by itself when opened. Online models are off: Chat's online path refuses every request (ONLINE_OFF); keys and provider
settings are kept.

## Chat's sheets
The drawer opens these sheets: Projects, Instructions, Memory, Files, Termux files ($HOME), Prompts, Termux, Mesh (local
models), Online, Fit (what fits this phone now), Recipes (build recipes), Knowledge pack, Lessons, Skills, Adapters, Lab (the
live speed test and tests per model), Phone, Cluster, Family, About, Settings, Connect Termux (the setup line) and Pick a model
(on this phone). The + button opens Image, File or .zip, From Files, Prompt and Search the web. Web search has its own sheet
(when to search, the search engine, an optional Brave Search API key). GitHub and Hugging Face have sheets with your account:
public repositories and public models work without a token.
<!-- covers: sheets -->

## Local models (Mesh)
Mesh is where the models on this phone are kept: Model files (rename, move, download, which models each chat uses), each model
with its name and size (and whether it is in the mesh), Add a model (one file by its path, or Browse; files without a path are
looked for in the default models folder) and Get a model from Hugging Face. Fit says which of your models fits this phone now
(memory and heat). A model too big for free memory is the most common reason Android stops a long answer.

## Lessons, skills and the knowledge pack
Lessons keeps what the family learned (kept lessons, lessons by branch, the English dictionary). Skills shows the skill
branches and sub-branches. The knowledge pack is the cards that come with Meridian; search by meaning over them runs in Termux
(the embedding model and the search index), plain word search always works.

## When Chat does not answer
If a family app says Chat's model server was not running, open Chat: it starts the server by itself. If answers stop half-way
on long work, close heavy apps (games, the camera) or pick a smaller model in Fit. If Chat cannot reach Termux, connect it once
(Connect Termux) and check that Termux is from F-Droid.
