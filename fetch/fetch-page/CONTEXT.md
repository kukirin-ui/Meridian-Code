# Fetch page

Chat and Parallel's public page reader and search-service GET helper.

- Kind: service · state: built · after: phone/net-switch

    WebGet       the page's webGet from the old shell's smali (WebGet.get)
    PageReader   the page's meshReadPage (Deck.meshReadPage, MainActivity.n and o)
Both are plain Java. Public requests use `phone/net-switch` `PinnedHttps`: every DNS answer is checked, the validated IP is pinned, TLS remains end-to-end, and each redirect is revalidated. Public cleartext HTTP is refused; tests use a local server through an explicit test seam.
