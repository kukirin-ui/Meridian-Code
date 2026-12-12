# Coder

Parallel's Coder page. Write new is Code on request (fixer/code), moved here from the Fixer page; Parallel's generator
block hands its card in (window.coderCodeCard) and keeps painting and binding it. Work on a project is an agent that
changes a project folder in Termux the way a coding agent does.

- Kind: service · state: built · after: -

## How a run goes

1. Gather, no model: the project's notes file (MERIDIAN.md, else AGENTS.md or CLAUDE.md) and its "Check: <command>"
   line, a map of the source files with their definitions, the files the task's words point at, Core's knowledge cards
   for the task (MeridianKnowledge.forModelAsync), and the check's result before anything changes.
2. Plan: the router's agent job writes 2 to 6 steps; they are the task list (tick marks one done).
3. Work: one tool call per turn in a plain text form (TOOL: name, fields; an edit is a SEARCH/REPLACE block). Tools: map,
   list, read, search, find, edit, write, run, check, tick, ask, finish.
4. Check: finish is accepted only when the check passes after the last change; else the result goes back to the model.
5. Review: the judge job reads the diff and says OK or its concern. The outcome goes to Core (evr.outcome).

## Why it is built this way (researched 2026-12-12)

- The system does what it can decide itself, the model only what it cannot. Agentless (Xia et al., 2024) resolves more
  with a fixed localize, repair, validate path than the agents of its time, without letting the model choose actions;
  weak local models gain the most from this. So gathering, localizing and checking need no model here.
- Our own text form, not llama.cpp's tool templates: those break with some local models (Qwen 3.5's template and
  llama-server, issue 19872). On a llama.cpp port a GBNF grammar holds the reply to the form; a server that refuses it
  is asked again without it, once, and the run goes on.
- SEARCH/REPLACE edits (Aider's default format), with Aider's fallback that ignores indentation and trailing spaces and
  gives the file's indentation back. An edit must match exactly one place.
- An edit that breaks the file's syntax is put back at once (SWE-agent's linter guard); search answers are short lines
  (SWE-agent found more context per match confuses the model).
- Old tool results are shortened when the conversation grows past the budget, without a model.

## Models

agent: 8080 (the main model, the MoE) first, else 8081; plans and edits. judge: 8082; reviews. The page names jobs, never
ports (bus/ports/web/meridian-ask.js asks Core). A big model and a second big one do not fit in 12 GB together; Core's
Fit and Residency decide what runs.

## Files

coder.py (inside meridian-coder.js, so there is one copy) is installed by the page into ~/.meridian/cache/agent-coder/
when missing or changed (named by a hash of its text). Undo copies: ~/.meridian/state/agent-coder/undo/<project>/<turn>.
It touches only the project folder (inside home or shared storage, never home itself); paths that leave it are refused.
Commands run with PYTHONDONTWRITEBYTECODE, so a check never runs stale bytecode after a same-size edit.

## Permissions

Ask before every change (default): edits and commands wait for Allow with the diff or the command shown. Edits
automatic: commands still wait. All automatic: nothing waits. Reading never waits. Every change can be undone.

## Not done

- No fault localization by test coverage (Ochiai) yet: the check's output is what the model gets.
- No proven card is written from a finished run; the outcome is reported, the Fixer's cards are untouched.
- Not run on the phone: tested with a real shell and a scripted model (codertest.js).
