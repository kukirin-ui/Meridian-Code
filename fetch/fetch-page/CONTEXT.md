# Fetch page

Chat and Parallel's public page reader and search-service GET helper.

Search requests use Brave and DuckDuckGo's fixed HTTPS origins, or an exact HTTPS origin explicitly configured by the owner for SearXNG/custom search. The configured origin is passed with each request; redirects must remain on that same origin. All production connections use `phone/net-switch` `PinnedHttps` and its public-address checks.

- Kind: service · state: built · after: phone/net-switch · web after: front/chat-kit, kernel/page, kernel/text

    WebGet       the page's webGet from the old shell's smali (WebGet.get)
    PageReader   the page's meshReadPage (Deck.meshReadPage, MainActivity.n and o)
Both are plain Java. Public requests use `phone/net-switch` `PinnedHttps`: every DNS answer is checked, the validated IP is pinned, TLS remains end-to-end, and each redirect is revalidated. Public cleartext HTTP is refused; tests use a local server through an explicit test seam.


## The one reader

`web/meridian-reader.js` turns a page into what is written on it: headings, lists, tables row by row, code, in the page's order; menus, banners, forms and adverts stay out. Chat, NullCloud (reading and Studio), Parallel and research.read use it; there is no other. Tried on 29 December 2026 on 53 awkward pages in twelve languages: 31 came out whole and with no more than 5 % beside the text, where NullCloud's reader before it had 16 and Chat's one.

## research.read

`web/meridian-research.js` (Chat, NullCloud, Parallel) answers `MeridianEngines.ask("research", "read", { url })` with clean text, its source, the page's own date and when it was read. The page is fetched the app's own way: Chat's cancellable reader, NullCloud's reader (PDFs too), Parallel's reader. The internet switch is asked before anything goes out, robots.txt (RFC 9309: the longest rule wins, asked again after 24 hours) before the page. The newest 24 pages, 600000 characters at most, are kept in the app's own page storage: the same page is not fetched again within an hour, and offline the kept copy answers and says so. Chat's web answers read their pages the same way.

## Cancellation

`FetchCancellation` is an optional caller-owned token for one `PageReader.read` or `WebGet.get` operation. It closes the active response stream and disconnects the active connection synchronously; cancellation during connect, redirect, or body read is observed by the operation. Existing methods without a token keep their original synchronous behavior. Chat's `Deck` exposes bounded asynchronous `webGetAsync` and `meshReadPageAsync` operations, tracks one token per request, and exposes `cancelFetch`/`cancelFetches`. Chat's Promise-based search and page-reading pipeline uses these methods; the Stop action cancels outstanding research, and `ChatShell.destroy` closes the Deck executor. Existing synchronous bridge methods remain for shared/non-Chat compatibility. DNS resolution inside `PinnedHttps.open` happens before a connection can be attached, so DNS lookup itself is not interruptible.
