# JavaScript compat

Where JavaScript and Java differ (\b, \s, trim, toFixed, object key order, UTF-16 units), written once, so a station rewritten from the old JavaScript gives the old answers.

- Kind: rule · state: built · after: none

## Why it exists

Most of the old system is JavaScript. A rewrite is held to the old answers by differential tests; these are the places where the same code reads differently in Java. Once every station is rewritten and its golden test is retired, the stations that still need this are the ones whose behaviour was defined by JavaScript (the knowledge search's words).
