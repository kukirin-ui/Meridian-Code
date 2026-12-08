# Fetch page

NullCloud's work: fetch page.

- Kind: service · state: planned · after: -

    WebGet       the page's webGet from the old shell's smali (WebGet.get)
    PageReader   the page's meshReadPage (Deck.meshReadPage, MainActivity.n and o)
Both are plain Java (HttpURLConnection), so the shell calls them as they are; tested against a local server.
