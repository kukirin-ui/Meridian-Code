# Diagnosis tools

The two read-only tools Parallel's Diagnose puts into Termux. Python 3, standard library only; they never use the network
and never change the system.

- Kind: script · state: built · after: -
- script/analyze.py: runs every code analyser that is installed (clang, gcc, py-compile and the others it knows) on a
  project folder, with timeouts, and turns their output into observations; a minimal LSP client too.
  `python3 analyze.py <folder> --json`
- script/monitor.py: reads the phone's state once or on a watch: memory, storage, temperature, battery, Termux processes
  and logs, and keeps its own history in ~/.meridian/monitor. `python3 monitor.py once --json`
- test/: their own tests (Python unittest, 74 cases: real broken code through the analysers that are installed, a
  stand-in LSP server, the monitor's readings), run by diagtoolstest.js.

How Parallel gets them: tools/gen/gendiag.py writes fixer/flow/web/meridian-diag-tools.js (both files, gzip and base64, and
a version from their SHA-256), and tools/check/check.py checks that copy is up to date. Diagnose's SETUP command writes them
into ~/.meridian/diag only when you tap it; COLLECT runs them read-only.

Before Meridian-Code these were tools/diag/ in Clean-Meridian, and the old build (tools/assemble.py) made the page copy.
