# Download

NullCloud's web fetch.

- Kind: service · state: built · after: phone/net-switch

## Files

Public HTTPS page/PDF retrieval through the shared `phone/net-switch` `PinnedHttps` transport. Every redirect is revalidated and DNS results are pinned per request; public cleartext HTTP is refused, loopback cleartext remains local-only, and the internet switch is obeyed.

HTML is capped at 2.5 MB. Downloaded PDFs are capped at 100 MB and stop earlier if the 512 MB free-storage reserve would be crossed. A partial response is explicitly marked truncated; it is not represented as a complete source.

- `src/android/java/com/meridian/nullcloud/NcNet.java`
