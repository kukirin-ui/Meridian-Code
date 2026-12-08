# Proven settings

Ranks what bench-runner measured for a port and hands the best three to Core's knowledge. Keeps no database of its own.

- Kind: service · state: built · after: bench-runner, port-preset, library/mind, kernel/trust
- Proven.java: candidates(preset, measured values, their source), best(mind, port, n), apply(preset, card).

How it is built (decided 2026-12-08, from the owner's AutoTune example, its Mind adapter):
- Core's Mind (library/mind) is the only place knowledge is kept ("no app keeps a second database of record"). A result
  goes there as mind.put {kind card, title, body: the model, the preset's values, the numbers, the exact arguments; tags:
  port, role, build, moe} and mind.outcome {learner proven-settings, action bench, reward, evidence measured, card}.
- It sends library/mind's BuildCard (put + outcome), the contract for a build result. The trust is never set here: one
  bench on the phone makes the card OBSERVED, real use VERIFIED, a failed run UNVERIFIED (library/mind's rules).
- What it needs while it runs (the candidates, the partial results) is scratch under ~/.meridian/engine/proven-settings/
  and may be thrown away.
- The owner applies a result to a port (port-preset's set.sh); nothing changes a preset by itself.

Taken from the AutoTune example: candidates with their source, top three, the Mind payloads, real RAM only.
Not taken: its own SQLite of record (Mind is the store); 4 to 8 servers measured at once (see bench-runner).
