# Google's door: rules

## For every station

1. Uses only the stations named in `after` in station.json.
   Checked by: tools/check/check.py.
2. Keeps its own files only in its own folder.
   Checked by: tools/check/check.py.

## Its own

1. Nothing goes to Google while the owner has the internet off, whatever the rule says.
   Checked by: GoogleRulesTest.
2. What changes or deletes something at Google is asked every time.
   Checked by: GoogleRulesTest.
3. The list never holds what was sent, only how much.
   Checked by: GoogleRulesTest.
