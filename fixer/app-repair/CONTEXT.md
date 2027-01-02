# Own apps

The Fixer's page for an app of Meridian that fell over, from the crash to a new app that no longer does, on this phone.

- Kind: script · state: built · after: - · web after: kernel/page, phone/termux-jobs

## How it goes

`tools/repair/loop.py` does the work and keeps the record; the page shows that record and lets Aurora tell it. The steps: found (the newest
crash file, the line of the source), shown by a test (a new test that fails on the source as it is), repaired (a diff that makes that test
pass and breaks no test beside it), built (the one app, with tools/build/phone-build.sh app), signed (the owner, in Termux), works again (the
app on the phone is the signed one and left no new crash file).

- Nothing is taken on anyone's word. A step that fails keeps the ones before it and ends the ones after it.
- It works in a copy, a git worktree in ~/.meridian/repair. `keep` makes one commit on the phone; nothing is ever pushed.
- A repair may not change tests, tools/, signing, release or the build's own files: what judges it is not its to change.
- Over Online access the tool is `repair_app` (peer/online). A test and a repair are code, so they are asked about like a command, whole.
- The crash files come from care/health (Crash) and, for GleGoo, through Core's door for Google.

Like automated repair in the open (Google's Passerine writes a test that reproduces the bug before it repairs; Meta's Getafix proves each fix
by the tests), with one difference: the program it repairs is built and runs on the same phone.

## Not proven yet

The whole way was played on a real fault in a copy of this source, with the real builder and a throwaway key, on a computer. On the phone it
has not run yet.
