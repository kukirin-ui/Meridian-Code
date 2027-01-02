# GleGoo: rules

## For every station

1. Uses only the stations named in `after` in station.json.
   Checked by: tools/check/check.py.
2. Keeps its own files only in its own folder.
   Checked by: tools/check/check.py.

## Its own

1. Only Http opens a connection, and only to Google.
   Checked by: test/onedoortest.js.
2. Asks for none of the family's permissions.
   Checked by: test/onedoortest.js.
3. Nothing that changes, deletes or is asked about leaves without the owner's tap on what is shown.
   Checked by: test/glegootest.js and core/google's GoogleRulesTest.
4. No token, no client secret and no key reaches the page, a log or Core.
   Checked by: test/onedoortest.js.
5. Gemini uses a service only after the owner's yes, and is told the truth when he says no.
   Checked by: test/glegootest.js.
6. With a service open, Gemini opens no web page by address.
   Checked by: GeminiTest.
7. What costs money says so before the tap.
   Checked by: test/glegootest.js.
