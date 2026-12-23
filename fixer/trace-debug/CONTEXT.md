# Trace debug

Parallel's fixer workflow: trace debug.

- Kind: service · state: built · after: - · web after: kernel/page

## Files

Training traces for the owner's models (off by default) and the debugger engine (meridian-trace.js, meridian-debug.js). Moved from Parallel's page unchanged.

- `web/meridian-debug.js`
- `web/meridian-trace.js`

Where a program stops, Parallel's Debugger page also asks `build.look` about the project around it: who calls the place, what it
uses, and what the project's own files say about the error. No model is needed; "Give it to the Coder" hands the stop, the
variables and those facts to the Coder's model as a task the owner starts.
