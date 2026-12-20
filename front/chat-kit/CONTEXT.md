# Chat page kit

Chat's page ground: the saved state every part of the Chat page shares (prefs, cfg, chats, X, the files store), the redraw request the app fills, and the small page tools (toast, haptic, icons, status line).

- Kind: store · state: built · after: - · web after: bus/ports, kernel/page

## What it holds

Chat's page is one document; every station's part of it (`chat-<area>-<id>.js`) shares one global scope. What several parts
share lives here, below all of them (layer 1, `tools/check/layers.json`), so no part reaches up into the app:
- the saved state and its saving: `prefs`, `cfg`, `chats`, `X` (with the files store `fput`/`fget`/`fdel`);
- views of that state the engine's parts read: the model list (`meshModels`, `meshPath`, `meshTune`), the ports' roles (`MAIN_PORT`, `ROLES`, `pipeState`, `roleModel`);
- the redraw request `paint()`: the app hands in the function that draws the page (`paintWith`);
- events (`chatFire`/`chatOn`) and slots (`chatSlot`/`chatCall`): a lower part says what happened, or calls what a higher part handed in;
- the page tools: `toast`, `haptic`, `svg`, `watchSay`.

It loads before every station's part (front/chat/web/index.html). `tools/check/jsdeps.py` checks that nothing in it needs a station above it.

## Core's job records

coreRecord() only reads tlm.work.chat: Chat looks at a turn that was still running in Core when Chat closed, and
MeridianJobs.wait then waits for it. Chat starts and waits on Core jobs only through MeridianJobs (phone/termux-jobs).

## Role ports

- The main and helper seats resolve by their declared server names in `MeridianBus.models().servers`.
- Chat's `judge` role resolves through the router's `format` seat in `MeridianBus.models().jobs`; the router's separate `judge` job is for Fixer/Forge review, even though both currently use the same CPU port.
- No numeric fallback is supplied for the real Chat roles. Missing or invalid registry routes fail closed before an HTTP request.
