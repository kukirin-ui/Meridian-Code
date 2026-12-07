# Delta debugging

Shrinks a failing input to a 1-minimal one that still fails (Zeller's ddmin), within a test budget.

- Kind: service · state: built · after: none

## The code

src/main/java/meridian/fixer/ddmin, tested in src/test/java (CI: gradle test).

- Generic over any list (lines, flags, settings); the test is the owner's runner (a Sandbox run); stops at maxTests and says so.

## Where it was before

- nowhere

## Notes

- Nothing in the old code did this.
