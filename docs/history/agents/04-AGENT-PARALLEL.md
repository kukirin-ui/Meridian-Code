# Agent 04 — Meridian Parallel end-to-end audit

## Mission

Trace Parallel's workstation behavior from user command/action to the actual process, filesystem/native effect and final UI result. Verify Core and shared-service boundaries.

## Scope

Inspect Parallel frontend, Android bridge, Termux/proot execution, command dispatch, Fixer, diagnostics, Lab/Engineering Kernel, file access, process management, permissions, ports, events and lifecycle.

## Required trace areas

- Console command entry through validation, authorization, shell/process start, output capture, exit status and UI presentation.
- Distinguish job accepted/started/completed/lost from actual process exit success. Parse and propagate exit codes and error markers.
- Cancellation, timeout, duplicate execution, process death, partial output, retry and cleanup.
- Termux/proot environment construction and ownership of toolchain paths, environment variables and driver selection.
- Fixer flow from issue detection through evidence collection, candidate generation, validation, apply/rollback and final result. Trace external Knowledge API calls only at the boundary; do not inspect cards/tree contents.
- Diagnostics and Lab hardware reads: identify canonical owner and prevent duplicate readers or inconsistent device profiles.
- Core/shared API consumers, mirror/event usage, persistence and restoration.
- Activity/WebView pause/resume/destroy and process restart behavior.

## Required deliverables

1. Command/process end-to-end matrix, including exact success semantics.
2. Fixer and diagnostics dependency matrices, including ownership and rollback paths.
3. Five-app matrix for shared capabilities used/not used by Parallel.
4. Defects with full call graph and focused owner-level repairs/tests.
5. Updated Parallel CONTEXT/RULES and relevant docs.
6. Exact-SHA validation report and strict completion status.

## Hard constraints

- A Termux job marked completed is not automatically a successful shell command; prove exit status.
- Do not duplicate Core-owned hardware, permission, model-routing or shared data logic.
- Do not audit individual Knowledge Cards or Knowledge Tree internals; trace API contracts/callers only.
- Do not merge, delete branches or force-push.
