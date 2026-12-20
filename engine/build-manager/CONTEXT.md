# Build manager

One build per preset, built once, copied into each world that uses it; never two builds at a time.

- Kind: service · state: built · after: - · web after: port-preset, front/chat-kit, front/workspace-selector, hardware/cpu-clusters, kernel/page, phone/termux-jobs

## Where it is today

- apps/chat/web/tweaks-pro.js (launch, parse, compare, cmpModel)
- apps/chat/web/ports-page.js (buildLog, bline, act, take)


## What the code really does

- launch() starts the build detached and parse() reads its status file (state, steps, programs).
- compare()/cmpModel() run the package build against the own build on one model and write ~/.meridian/use_build.
- ports-page.js act()/take() run a port's build action and read it back.

## Inputs

a preset, the worlds that use it

## Outputs

a finished build, its status, the comparison result

## Correction to the map

The map pointed at shared/java/port/Port.java: that file is the apps' bridge to the family (MeridianData, MeridianWork, import), not a build manager.

## Taken in (2026-12-08, with the owner's yes)

- builder (found): Builds one llama.cpp from one preset, static, in its own CMake folder. The same job: building a port's llama.cpp.
- world-ensure (found): Makes a world's build match its preset: copy an existing build, or build once in the background. The same job: a port's build matching its preset.


## Termux result contract

\`termuxRun()\` resolves a job-completion record, not a shell-success boolean. Its \`ok\` field means the job finished and was not lost; the captured output ends with \`exit N\`. Runtime environment apply must require both \`r.ok\` and shell exit code 0, and must keep \`envDirty\` set when the job failed or the requested driver is unavailable. The generated script starts with \`set -e\`; optional \`vulkaninfo\` diagnostics are non-fatal and cannot override a successful atomic environment-file write.
