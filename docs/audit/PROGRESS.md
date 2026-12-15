# Audit progress

Repo: `/workspace/m402`, `kukirin-ui/Meridian-Code`, branch `integration-audited`.
This file is the running register. It is not a claim that the five apps are finished.

## Done in this pass

- Confirmed the tree is Meridian-Code, remote `origin` = `https://github.com/kukirin-ui/Meridian-Code.git`.
- Core Setup (A1, A2), one unit:
  - A missing Termux package had no Install control. Each missing row now has Install. It starts `setup.run`, which is the existing Termux job that installs every package on that list which is not there yet. It does not pretend to install one package by a second mechanism.
  - While step `termuxsetup` is `running`, missing rows say `installing` and the page shows the step text Termux last printed. That used to follow a 54-second page timer, so a long install fell back to `to install`.
  - No invented percent. The script does not report one during `pkg install`.
- Test: `front/core/test/uefitest.js`, both new checks passed (`all passed`).

## Already on the branch before this pass

- Core Boot Fit is read once per look (`4b588993`). `uefitest` still checks it asked once when the read fails.
- Parallel Labs wires `MeridianRepro.use(doctorRun())` before the Android tab looks (`d28cceaf`). Not covered by a separate test yet.

## Not done

- The other four apps are not page-audited.
- Duplicate sweep, architecture pass, and the final five unsigned APKs are not started. Those APKs wait until that scope is actually finished.
- Next unit: the other long jobs that still have no live step (search index build, Parallel's kit download).
