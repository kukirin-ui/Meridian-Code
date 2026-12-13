# Labs runner

Work a phone cannot do, on GitHub, started by Parallel's Labs (Labs › Test › Runner).

- Kind: script · state: built · after: -
- script/emulator.sh: boots a virtual Android phone on GitHub's KVM runner and tests it the way Labs tests a phone: boot
  time, services, HALs, SELinux, crashes, ANRs, packages, an app start and a second boot (EMULATOR evidence).
- script/kernel.sh: builds the Android Common Kernel's GKI configuration (Image and modules) for this phone's branch
  with clang (HOST evidence).
- script/result.py: adds one result to $OUT/results.json, the file Labs reads back.
- .github/workflows/labs-runner.yml runs them, only when started (no Actions minutes on a push), with the inputs Labs
  sends: job (emulator or kernel), id, api and branch; each run uploads labs-<id>.

How Labs uses it (lab/lab/web/meridian-labs-runner.js): in Termux, `gh workflow run labs-runner.yml -R <repo>`, then
`gh run list` and `gh run download labs-<id>`. The repository is a setting in Labs, kukirin-ui/Meridian-Code by default.
GitHub starts a dispatched workflow only from the repository's default branch, so it can be started once
integration-audited is the default branch.

Before Meridian-Code these were tools/labs-runner/ and the workflow in Clean-Meridian.
