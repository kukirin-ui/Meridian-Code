# Fingerprint

The same failure seen twice gets the same id, so a fix that worked once is found again.

- Kind: converter · state: built · after: evidence, kernel/text

## The code

src/main/java/meridian/fixer/fingerprint, tested in src/test/java (CI: gradle test).

- Sentry's issue grouping: own stack frames (no line numbers) first, then error type and message, then the message alone, always without its parameters (paths, positions, numbers, addresses, versions, quoted values).

## Where it was before

- nowhere

## Notes

- Nothing in the old code did this; Diagnose matched cards by text search only.
