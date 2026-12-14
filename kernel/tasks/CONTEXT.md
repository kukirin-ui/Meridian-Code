# Tasks

The bounded thread pools of a process, one owner for all of them: named threads, a fixed number at once, a bounded line, a clear answer when full, measured use, and a stop when their owner ends.

- Kind: rule · state: planned · after: -

## How it works

`Tasks.pool(name, threads, waiting)` gives the process's one pool by that name. `run(task)` returns null when the pool
took the task, else the reason in words ("core.work is full: 16 tasks running and 32 waiting. Try again when one
ends."); nothing runs then. `executor()` is the same pool for code that takes an ExecutorService: a full pool throws
RejectedExecutionException with that reason. `stats()` gives each pool's threads, busy, peak busy, waiting, longest
line and refusals.

Core = max threads with allowCoreThreadTimeOut: a ThreadPoolExecutor with a bounded queue otherwise adds threads past
its core size only once the queue is full, so a long job (a six-hour Termux stream) would make later jobs wait behind
it while threads were still allowed.

## Who owns which pool

- `core.work` (core/work WorkService): 16 threads, 32 waiting; made in onCreate, stopped in onDestroy. A refused job
  ends at once with "Core is busy: ...".
- `elevation.clients` (phone/elevation ElevationServer, the shell-user helper process): 4 threads, 4 waiting; stopped
  when the server closes. A refused client is told "busy: ..." and closed.
- `nullcloud.bridge` (front/nullcloud NullShell): 4 threads, 16 waiting; each screen takes one hold
  (`Tasks.take`) and gives it back when destroyed (`release`); the pool stops when the last screen lets go, so an old
  screen that ends after a new one started never stops the new one's pool.
- `lab.vm.work` 1 thread, 4 waiting; `lab.vm.events` 1, 16; `lab.vm.streams` 8, 8 (lab/vm VmLab, Parallel's
  process): the downloads, boots and stops in order, AVF's callbacks, and each VM's console and log readers.

`stop()` gives back the tasks that were still waiting and never ran, so their owner can answer whoever waits for them
(Core's WorkService ends each with an error, core/work WorkJob).
