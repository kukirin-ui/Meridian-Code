# Meridian Round 2 — single-operator end-to-end audit and repair

**Working model:** one operator — the user and ChatGPT. This document supersedes the former A1–A6 parallel-agent work distribution. Do not create, assign, coordinate or wait for separate agents.

## Purpose

Complete the end-to-end function and dependency audit across Meridian. Work is organized by function ownership and dependency order, not by isolated agent assignments or arbitrary file counts.

## Scope

All areas are available for inspection and repair when required by the dependency graph: Core, Chat, Gaming, Parallel, NullCloud, Health, Doctor, Mind, Pulse, Deck, Fixer, Lab, shared services, bridges, ports and native code.

There is no blanket rule forbidding work in Gaming, Health, Doctor, Mind, Pulse, Deck or another app. A station's canonical ownership identifies where its implementation belongs; it does not prohibit the single operator from tracing, testing, repairing or integrating that station and its consumers.

The narrow Knowledge Library content-review exclusion remains as described in `docs/agents/00-COORDINATION-AND-BOUNDARIES.md`. It does not exclude library API boundaries, integration contracts, callers or concrete defect repairs.

## Required behavior trace

For every assigned user-visible or system behavior, record:
- entry point and initiating event;
- every direct and indirect caller, wrapper, provider, dispatcher and dynamic route;
- canonical implementation owner and public contract;
- recursive downstream dependencies and side effects (DB, files, shared memory, permissions, service, network, JNI/native, Rust/C/C++, ports/events);
- all final consumers and observable state;
- thread/executor, lock, resource and lifecycle owner;
- timeout, failure, cancellation, retry, duplicate request, pause/resume, destroy and process-restart behavior;
- exact evidence for every material edge.

Follow the dependency closure in both directions. Do not stop at the named function if its callers or callees affect other Meridian areas. Do not duplicate a shared function; repair its canonical owner and update all affected consumers.

## Branch and change protocol

1. Start from the current `integration-audited` head and record its exact SHA.
2. Use one coherent task branch for the complete repair. Do not create branches per app or per former agent role.
3. Do not copy stale branches or archives over current source. Port only changes proven to be missing.
4. Before editing shared code, inspect all callers and downstream dependencies.
5. Keep Android bridge names, station contracts, port schemas, permissions, generated registries and frontend calls synchronized.
6. Inspect the complete final diff for unrelated changes, missing tests, generated drift and accidental deletion.
7. Do not merge, delete branches or force-push unless the user explicitly authorizes that action.

## Test and evidence requirements

For every command, record exact command, working directory, exact branch/SHA, exit code, passed/failed/skipped/not-run counts and useful failure output. Separate static/source checks, Java/JVM tests, Gradle builds, Android builds, emulator tests and physical-device tests. Do not copy passes from an old archive or another branch. Missing toolchain, SDK, dependencies, network or device means NOT RUN with a named blocker.

Every repair requires regression coverage at the canonical owner and affected consumer boundaries. For asynchronous/resource paths, include timeout, cancel-vs-success race, stale callback, retry, pause/resume, Activity/WebView destroy and process restart as applicable.

## Final acceptance gate

A repair is complete only when:
- the behavior is traced from source to every material consumer and recursively through its dependencies;
- one canonical owner and stable contract are established;
- all affected apps/stations are accounted for;
- implementation, regression tests and relevant CONTEXT/RULES/ownership docs agree;
- exact-SHA test evidence is recorded;
- all unresolved dynamic or external edges are named.

Use only these statuses:
- **COMPLETE** — graph closed, ownership/contracts verified, exact-SHA tests pass, no material unresolved edge.
- **COMPLETE WITH NAMED BLOCKERS** — inspectable graph closed and repaired; only bounded external validation remains.
- **NOT COMPLETE** — material path, owner, contract, lifecycle or validation remains unknown, unverified or broken.
