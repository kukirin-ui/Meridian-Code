# Download: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (station import/ownership scan).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: `PinnedProxyTest`: HTTP proxy forwarding, HTTPS CONNECT tunnel, and private/shared/documentation IP rejection.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. NullCloud's web fetch: Android code compiled into NullCloud; only globally routable HTTPS addresses, DNS-pinned to the checked IP; cleartext HTTP only for loopback, the internet switch obeyed, PDFs saved above the storage floor  
   Checked by: CI: the nullcloud job; phone check: docs/REPOSITORY_AUDIT.md item 14
