# Download

NullCloud's work: download.

- Kind: service · state: built · after: phone/net-switch

## Files

NullCloud's web fetch: a public http(s) page or PDF, redirects checked, DNS results classified and pinned per request through a loopback-only proxy (HTTP and HTTPS CONNECT), the internet switch obeyed, PDFs saved to the cache with a storage floor (NcNet).

- `src/android/java/com/meridian/nullcloud/NcNet.java`
- `src/android/java/com/meridian/nullcloud/PinnedProxy.java`
- `src/test/java/com/meridian/nullcloud/PinnedProxyTest.java`
