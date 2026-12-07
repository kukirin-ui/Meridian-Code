# Ladder

The fix rungs smallest first, walked one at a time; a failed verification goes back to diagnosis; when a fix may become a recipe.

- Kind: service · state: built · after: causes, checks

## The code

src/main/java/meridian/fixer/ladder, tested in src/test/java (CI: gradle test).

- Fix (an INSPECT rung that writes becomes REPAIR and is reviewed), Ladder (dedupes rungs that contain each other, OFFERED, VERIFIED, BACK_TO_DIAGNOSIS, EXHAUSTED; nothing runs by itself) . When a fix may become a recipe is kernel/proof (Recipe), one rule for every learner.

## Where it was before

- apps/parallel/web/meridian-diag.js (UNDO_CMD)

## Notes

