# Test tools

For the JVM tests of stations that run real scripts: finds programs on PATH, so a test runs on a Linux machine and in Termux alike, and keeps the phone's own Termux:API out of it. Never packed in an app.

- Kind: rule · state: built · after: -

## The code

`Programs.has("python3", "curl")` in a test's `assumeTrue`; `Programs.quiet(builder, home)` before a script that calls
Termux:API (start.sh takes the wake lock) is started.
