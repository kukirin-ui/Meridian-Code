# Autofeed

Parallel's fixer workflow: autofeed.

- Kind: service · state: built · after: - · web after: bus/ports, flow, template-repair, trace-debug, kernel/clock, kernel/page, kernel/text, library/mind, library/tree-link, phone/termux-jobs

## Files

The Auto feed (the generator feeds Diagnose and every proven fix becomes a card) and the error generator (meridian-autofeed.js, meridian-gen.js, meridian-gen-data.js). Moved from Parallel's page unchanged.

- `web/meridian-autofeed.js`
- `web/meridian-gen-data.js`
- `web/meridian-gen.js`

## The Coder as the last rung

With start({ coder: true }) (the Fixer page's switch "The Coder takes what the Fixer did not fix"), a generated case
that the whole ladder did not fix goes to the Coder, the whole agent (agent/coder, reached as the page's "coder"). The
case becomes a project folder in Termux (~/meridian-sandbox/coder/<id>): its files, .meridian-expected (what it must
print), .meridian-check.sh (builds, runs, compares) and MERIDIAN.md naming that check. A Coder session works on it with
every change automatic and keeps no card itself (cards: false). Its fixed files are read back and judged by the
Sandbox's verify, the same judge as every rung; only a pass is kept and becomes a card here (tools.repair
"model:coder", counted as byCoder). The folder is removed when it ends. It takes the models' queue like the model lines.
Off by default: one Coder run is many model calls. Test: test/codernighttest.js (the real Coder, a scripted model, the
local Sandbox, a temporary Termux home).

## The Repair engine's asks

repair.fix and repair.diagnose are answered at the end of web/meridian-autofeed.js (their input and output are described there), over fixCase, the
one ladder. MeridianAutoFeed.fixCase, runOwn and MeridianDiag.fixCase stay for the callers that have not moved. Core answers
repair.diagnose for a program and its error when Parallel is closed (core/fixer Diagnosis). Test: test/repairasktest.js.

## The Program tab and the school

- `web/meridian-fixer-program.js` the Fixer's first tab: a whole program and what it should print; every bar is one real run (MeridianAutoFeed.runOwn, the duel of fixer/template-repair)
- `web/meridian-school.js`, `web/meridian-school-tasks.js` 294 small broken programs; a day's portion is repaired again on the charger, and a task that is no longer done gets its reason and goes to the duel. The tasks are read only when the school runs
