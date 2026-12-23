# Work

Core's long-running work service. Apps submit jobs to Core so work can continue when the sending app's page is paused or closed.

- Kind: service · state: built · after: kernel/json, bus/ports, core/settings, engine/router, engine/residency-manager, engine/fit, hardware/system, hardware/profiles, phone/termux-jobs, hardware/platform, engine/port-health, kernel/tasks, kernel/facts, library/mind, fixer/isisnot, kernel/rust
- Dependencies: `kernel/json`, `bus/ports`, `core/settings`, `engine/router`, `engine/residency-manager`, `engine/fit`, `hardware/system`, `hardware/profiles`, `phone/termux-jobs`, `hardware/platform`, `engine/port-health`, `kernel/tasks` (see `station.json`).

## Job contract

The Android service is started with action `com.meridian.core.WORK` and permission `com.meridian.permission.CORE`. Each job publishes progress and its final result to the sender app's `tlm.work` port using `WorkRecord`.

Supported work includes:

- `http`: network/model requests, routed through the shared router and subject to Core's network policy.
- `shell` and `termux`: helper commands and Termux jobs, including streamed output and cancellation.
- `wake`: request a model server start through the residency/fit path.
- `phone`: publish Core-owned device readings.
- `lease`: manage an app's task lease.
- `watch`: apply the Gaming profile watch using Core's readings.

Which running model gets a job is decided in one place, `WorkService.decide` (the router's `Choice`, with what each server says it is and Core's record: `ModelFacts`). The job's route record names the model that answered, and why it was chosen when the record decided.

The service also owns the current foreground app information and the hooks used by maintenance, Termux completion and peer/model work. Exact job inputs and outputs are defined by the typed port and the Android service implementation.

## The way to Termux

Every command goes over one open line (`TermuxWire`; at its other end `native/wire`, a Rust program Core carries as
`libmeridian_wire.so` and Termux runs from Core's library folder). RUN_COMMAND starts it once; then a command is a frame on a
connection that is already there. The line asks whether Termux still lives when it was quiet for 20 s, leaves Termux after
10 minutes without work, and is started again when it is gone. A job is sent a second time only when the line was gone
before Termux had it. Where the program cannot run, each command goes through RUN_COMMAND by itself, as before the line, and
the line is tried again after 10 minutes; `TermuxRunner.wireState()` says why. Self-Test's step `core.line` measures both.
A script finds the program under `$MERIDIAN_WIRE` (`prove`: the Sandbox's runner).

A change on a port somebody waits on (`tlm.work.*`, `cmd.*`, `evr.qa`) is told without Android's 10 s delay for apps that are
not on screen, and a page hears a script's end from Core (`MeridianJobs.heed`) instead of looking once a second.

## Lifecycle and failure behavior

Every accepted job must receive a terminal result (done, error or cancelled). If the service is shutting down, queued and running jobs are completed with an error for their sender rather than being left without a response. A streamed Termux job is read only from the connection carrying that job's token. Its cancellation request is recorded independently of the PID event, so a cancel received before Termux publishes the PID prevents launch when possible and terminates the process as soon as the PID arrives.

## Verification

Pure-Java behavior is covered by the station tests. Run `gradle :core:work:test`. Android service, Binder/permission, Termux and device-reading behavior still requires Android/device verification; JVM tests alone do not prove those runtime integrations.
