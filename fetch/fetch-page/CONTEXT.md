# Fetch page

Chat and Parallel's public page reader and search-service GET helper.

Search requests use Brave and DuckDuckGo's fixed HTTPS origins, or an exact HTTPS origin explicitly configured by the owner for SearXNG/custom search. The configured origin is passed with each request; redirects must remain on that same origin. All production connections use `phone/net-switch` `PinnedHttps` and its public-address checks.

- Kind: service · state: built · after: phone/net-switch · web after: front/chat-kit, kernel/text, lang/translate, library/learn-gate, library/pack, library/search

    WebGet       the page's webGet from the old shell's smali (WebGet.get)
    PageReader   the page's meshReadPage (Deck.meshReadPage, MainActivity.n and o)
Both are plain Java. Public requests use `phone/net-switch` `PinnedHttps`: every DNS answer is checked, the validated IP is pinned, TLS remains end-to-end, and each redirect is revalidated. Public cleartext HTTP is refused; tests use a local server through an explicit test seam.


## Cancellation

`FetchCancellation` is an optional caller-owned token for one `PageReader.read` or `WebGet.get` operation. It closes the active response stream and disconnects the active connection synchronously; cancellation during connect, redirect, or body read is observed by the operation. Existing methods without a token keep their original synchronous behavior. Chat's `Deck` exposes bounded asynchronous `webGetAsync` and `meshReadPageAsync` operations, tracks one token per request, and exposes `cancelFetch`/`cancelFetches`. Chat's Promise-based search and page-reading pipeline uses these methods; the Stop action cancels outstanding research, and `ChatShell.destroy` closes the Deck executor. Existing synchronous bridge methods remain for shared/non-Chat compatibility. DNS resolution inside `PinnedHttps.open` happens before a connection can be attached, so DNS lookup itself is not interruptible.
