# Code slice

A long program to the part the error is about: the named lines, their whole functions and what those call.

- Kind: converter · state: built · after: evidence, kernel/jscompat, kernel/json

## The code

src/main/java/meridian/fixer/codeslice, tested in src/test/java (CI: gradle test).

One public class, four calls; twelve languages through one table (Lang), so a new language is one entry there:

    CodeSlice.slice(failure, files)                  what the model is shown: the whole program (300 lines or less), or
                                                     segments: each named line with its function, the functions those
                                                     lines call while the budget lasts, at least 50 and at most 300 lines
    CodeSlice.regions(failure, files, slice, may)    the parts the model rewrites whole (at most 4); with a locked file
                                                     (a test), the functions its failing line calls
    CodeSlice.locations(error, files)                the file:line places an error names, the failing one first
    CodeSlice.numbered(file, segment)                "12| code", as the model reads it

Where the error names no line: names it mentions, then the print of the first expected line that is missing, then main.

## Held to the old answers

golden.js runs the old JavaScript in node over 702 generated programs (the ten legacy languages, 40 to 3200 lines, one or two
files; errors in every form it reads, names only, wrong output, none) and writes src/test/resources (cases.json.gz,
golden-slice.json). CodeSliceSameAsOldTest must give exactly the same; a change of one budget fails it.

    node golden.js <clean-meridian>/apps/parallel/web/meridian-diag-fix.js found/meridian-diag-fix.js src/test/resources

## Where it was before

- apps/parallel/web/meridian-diag-fix.js (locations, matchFile, indentOf, blank, kind, blockFrom, enclosing, defRe, calls, addSeg, merge, count, hitsOf, makeSlice, namedLines, outputLines, mainLine, fileOf, headName, defsOf, regionsFor, numbered)

## Notes

- Kept as the old code did, on purpose: a line past the end of a file reads "undefined" (never matches a header, is
  never blank), and a segment widened around a hit near the top may start before line 1.
