# Transitive dependency closure procedure

Use this for every Meridian task that changes a function, bridge, port, shared service, data contract or user-visible behavior.

## 1. Start from the behavior

Write the externally observable behavior and acceptance conditions. Identify all entry points: UI actions, page redraws, Android bridge methods, provider calls, services, intents, scheduled jobs, CLI commands and native entry points.

## 2. Trace inbound edges

Find every direct caller, then every wrapper, adapter, dispatcher and consumer above it. Search by method name, interface, port key, event name, route prefix and serialized contract. Do not rely only on a text search for one method name when dispatch is dynamic.

## 3. Trace outbound edges recursively

For every changed method, follow its calls until the owning implementation or side-effect boundary is identified. Continue through helper methods that:
- read or write shared preferences, SQLite/FTS, files or generated registries;
- start/stop services, workers, threads, executors or jobs;
- use permissions, AppOps, notifications, Usage Access, network sockets or Android NSD;
- call JNI/native libraries, Rust, C/C++, Vulkan/OpenGL or external tools;
- publish events, mutate shared state, schedule callbacks or change lifecycle ownership.

## 4. Record the dependency matrix

| Node / edge | Caller | Owner | Contract / side effect | Thread / lifecycle | Regression evidence |
|---|---|---|---|---|---|
| Entry point | UI, bridge, provider, service or job | owning station | input/output and error shape | caller thread / callback | test |
| Shared method | all callers | one owner | schema, state, permissions | executor / lock | owner + consumer tests |
| Downstream helper | changed method | owning station | DB, file, native, network, event | cancellation / teardown | targeted test |
| Consumer | downstream result | consuming app | visible state and retry behavior | redraw / resume | UI/bridge test |

Extend the table for every material edge. Group repeated leaf dependencies only when their contract and owner are identical.

## 5. Check lifecycle and failure closure

For each async or resource-owning edge, verify:
- who creates and owns it;
- what happens on timeout, cancellation, duplicate start, failure and retry;
- what happens on pause, resume, Activity destroy and process restart;
- whether a callback can arrive after cancellation or owner replacement;
- whether the resource is released on every terminal path;
- whether state can be reported successful after a failed or incomplete operation.

## 6. Close the loop

After implementation:
- re-run caller/callee searches;
- check station `after`, `web_after`, ports, manifests, permissions and generated registries;
- update all affected `CONTEXT.md`, `RULES.md`, ownership/coupling docs and audit records;
- run owner tests and consumer tests on the exact branch SHA;
- record blocked tests as not run, never as passes.

## Completion rule

If one node fans out to ten functions, each to fifty more, or the graph crosses several applications, continue the traversal. Do not stop at the first successful unit test. If a dynamic or inaccessible boundary prevents closure, name it and report **complete with named blockers** or **not complete**, not complete.
