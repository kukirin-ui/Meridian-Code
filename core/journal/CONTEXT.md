# Journal

Everything that happened, in one place: each change of a fact on the Board and each job's outcome, with the build it happened in; a repeat of the same thing within minutes is one line with a count. The Flight recorder and Pulse are its views.

- Kind: store · state: built · after: kernel/db, kernel/json, core/secrets, bus/ports

## How it works

- `meridian.core.journal.Journal` over kernel/db's `Db` (tested on a real SQLite, library/test-db). One table, `journal`:
  first and last time, count, kind (`change`, `job`, `failure`, `note`), subject (a fact id, a job, a station), from and
  to, one sentence, a detail (an exit reason, a stack), the build ("222 4.0.2").
- Like Kubernetes' events: the same kind, subject, outcome and words (numbers and hex aside) within 10 minutes in the same
  build add to one line's count instead of writing a new line. A failure that repeats a thousand times is one line.
- A line whose text looks like a secret (core/secrets SecretScan) is written as "left out: it looked like a secret".
- The newest 20 000 lines and 30 days are kept; older lines are trimmed while writing.
- `find(kind, thisBuild, text, limit)` (newest first) and `counts()` (lines and times by kind, this build and earlier).
- On the phone: `CoreJournal`, its own database `meridian-journal.db` (bus/ports FrameworkDb), written on one thread.
  The page asks with `journal.find`.

## Who writes now

- core/board: every change of a fact (CoreBoard.publish).

Next: job outcomes and failures (Termux jobs, ports, the apps' crashes) write here, and the Flight recorder and Pulse read it.
