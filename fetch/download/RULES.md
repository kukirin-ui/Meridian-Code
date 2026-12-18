# Download: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in `station.json`.  
   Checked by: Gradle's declared station dependencies and `python3 tools/check/check.py --check`.
2. Keeps its own files only in its station; persistent data stays under the declared app storage roots.  
   Checked by: `python3 tools/check/check.py --check` and device-side storage review.
3. Public fetches use HTTPS through DNS-pinned `PinnedHttps`; redirects are revalidated, private/shared/documentation IPs are refused, public cleartext HTTP is refused, loopback cleartext is local-only, and the internet switch is obeyed.  
   Checked by: `phone/net-switch/PinnedHttpsTest` and the NullCloud bridge station test.
4. HTML is bounded to 2.5 MB. PDF downloads are bounded to 100 MB and stop when the 512 MB free-storage reserve would be crossed; incomplete bodies are marked truncated.  
   Checked by: `node tools/check/test_stations.js front/nullcloud` (`androidbridgetest.js`) and Android download tests.
5. When the station fails, it does not publish an incomplete response as a complete source.  
   Checked by: NullCloud source-ingestion regression tests and device fetch validation.

## Its own

1. Download responses remain bounded by the declared size and storage reserve; incomplete transfers are never reported as complete.
   Checked by: `node tools/check/test_stations.js front/nullcloud` (`androidbridgetest.js`) and focused Android download tests.
