# Fetch page

Chat and Parallel's public page reader and search-service GET helper.

- Kind: service · state: built · after: phone/net-switch

    WebGet       the page's webGet from the old shell's smali (WebGet.get)
    PageReader   the page's meshReadPage (Deck.meshReadPage, MainActivity.n and o)
Both are plain Java. Public requests use `phone/net-switch` `PinnedHttps`: every DNS answer is checked, the validated IP is pinned, TLS remains end-to-end, and each redirect is revalidated. Public cleartext HTTP is refused; tests use a local server through an explicit test seam.


## Cancellation

`FetchCancellation` is an optional caller-owned token for one `PageReader.read` or `WebGet.get` operation. It closes the active response stream and disconnects the active connection synchronously; cancellation during connect, redirect, or body read is observed by the operation. Existing no-token methods retain their original synchronous behavior. The Java API and local-server regression tests are present, but Android bridge/JS consumers have not yet been migrated to own and cancel these tokens; this station therefore has cancellation primitives, not end-to-end UI cancellation.
