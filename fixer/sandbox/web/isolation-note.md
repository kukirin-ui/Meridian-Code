# Isolation extension note (not yet implemented)

## Proposal
Optional proot-distro guest for high-risk / model-generated jobs inside the existing sandbox station.

- Install Alpine once via `pkg install proot-distro && proot-distro install alpine`.
- Launch with `--isolated` and bind only the job workspace.
- Core issues a short-lived capability token; the wrapper refuses to start without it.
- Residual risk must stay documented: proot is user-space path rewriting, not a kernel namespace boundary.

## Why here
`fixer/sandbox` already owns verification and rollback. Extending it keeps a single source of truth.

## Status
Design only. Device evidence and SECURITY.md update required before any claim of stronger isolation.
