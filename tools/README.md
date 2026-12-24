# tools

What keeps the repository honest and builds the apps. Nothing here runs on the phone as part of Meridian itself, except
the release and signing scripts the owner runs from Termux.

- `bench/`: benchmarks with fixed cases and their scorers (the Coder's bench, Chat's measure, the front door's router).
- `build/`: the APK build for all five apps (`build-app.sh`), the page assembler, natives and SDK setup.
- `capabilities/`: `capabilities.json`, the one list of what Meridian can do (`gen/capabilities.py` writes CAPABILITIES.md).
- `check/`: `check.py` (every station complete, every generated file current), the page and station test runners.
- `commands/`: `commands.json`, every command the owner runs on the phone (`gen/commands.py` writes COMMANDS.md).
- `gen/`: the generators: stations, ports, registry, manuals, inventory, CI paths and the rest; check.py says which to run.
- `runner/`: `meridian-runner-setup_v1.ps1` sets up a GitHub Actions runner on a Windows laptop; not used on the phone.
- At this level: the release and signing scripts (`release-all.sh` signs, publishes and updates the website in one run),
  `site-languages.sh`, which it runs first, lists what the website has no translation for, and a few one-off importers
  and audit tools.
