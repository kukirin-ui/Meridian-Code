# Pdf: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in `station.json`.  
   Checked by: Gradle's declared station dependencies and `python3 tools/check/check.py --check`.
2. Keeps its own implementation in the owning station; callers use the declared NullCloud/fetch interfaces.  
   Checked by: `python3 tools/check/check.py --check` and ownership review.
3. PDF extraction is bounded to 100 MB when the provider reports a known size, 120 pages and 400,000 output characters. Android versions below API 35 return an explicit unsupported result.  
   Checked by: `node tools/check/test_stations.js front/nullcloud` (`androidbridgetest.js`) and focused Android PDF tests.
4. Missing descriptors, renderer failures and truncation are reported; incomplete extraction is never presented as complete text.  
   Checked by: NullCloud PDF import regression tests and device validation.

## Its own

1. PDF extraction enforces the declared byte, page and output-character limits and reports unsupported Android versions explicitly.
   Checked by: `node tools/check/test_stations.js front/nullcloud` (`androidbridgetest.js`) and focused Android PDF tests.
2. Pages are read from the first, a short text is a scan, and exactly 100 MB is still read.
   Checked by: gradle :fetch:pdf:test (PagesTest)
