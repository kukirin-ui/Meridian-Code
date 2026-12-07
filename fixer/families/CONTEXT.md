# Families

Which kind of failure this is: every family that shows signs, the primary (what the user was doing) and up to three contributing ones.

- Kind: service · state: built · after: evidence

## The code

src/main/java/meridian/fixer/families, tested in src/test/java (CI: gradle test).

- Family (id, surface or root layer, signs), Classifier (register, classify). The surface family leads unless it is known only from the command while a root family matched the error itself.

## Where it was before

- apps/parallel/web/meridian-diag.js (register, classify, ctxFor)
- apps/parallel/web/meridian-diag-methods.js

## Notes

- The methods themselves (meridian-diag-methods.js, 765 lines) are in found/ and move over one family at a time, each with its checks, causes and fixes and a test.
