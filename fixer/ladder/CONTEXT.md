# Ladder

The fix rungs smallest first, walked one at a time; a failed verification goes back to diagnosis; when a fix may become a recipe.

- Kind: service · state: built · after: causes, checks

## The code

src/main/java/meridian/fixer/ladder, tested in src/test/java (CI: gradle test).

- Fix (an INSPECT rung that writes becomes REPAIR and is reviewed), Ladder (dedupes rungs that contain each other, OFFERED, VERIFIED, BACK_TO_DIAGNOSIS, EXHAUSTED; nothing runs by itself), Proof (necessity, negative check, goal still done: all three measured, or it is not proven).

## Where it was before

- apps/parallel/web/meridian-diag.js (UNDO_CMD)

## Notes

- Proof is the owner's rule of 2026-12-03 for the learning layer, written as code.
