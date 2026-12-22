# Button walk

Taps every control of an app once and says what broke. Self-Test's Full run starts it in each app: the page is loaded again in practice, where the bridges into Android only read and nothing it does is real.

- Kind: rule · state: built · after: -

## The code

`web/meridian-walk.js`, put before the first script of every app's page by tools/build/assemble_chat.py. Without its mark in
sessionStorage it does nothing but offer two checks to Self-Test: `walk.start` (minutes) and `walk.result`, over the bus
(front/shell MeridianQA) and in Core's page by `selftest.page`.

Practice: every name Java gives a page (BRIDGES) is fenced. A method runs only when READS names it; all others are refused and
counted, so nothing is run, sent, installed, deleted or opened. Storage goes into memory, no request leaves the page. When one
bridge cannot be fenced, the walk does not begin.

A fault is: an error while a control works; a control that does nothing; one that is covered in all of five places a finger
could take it, also after a fresh start of that screen; a window the phone's Back does not close.

## A new bridge

Add its name to READS with the methods that only read. A name in Java that is missing here fails `walktest.js`.
