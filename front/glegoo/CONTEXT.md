# GleGoo

The sixth app, only for Google.

- Kind: app · state: built · after: kernel/json

## How it is kept apart

GleGoo holds none of the family's permissions, so Android itself refuses it at every door of Core and the four apps. Its one way in is Core's
door for Google (core/google): the owner's rule for each service, the answer to each request, and a line in Core's list. Without Core, or with
the internet off in Core, nothing goes out. The hard offline tunnel (phone/net-switch) holds GleGoo too.

## How a request goes

`Desk` takes every request the same way: Core's rule, the owner's yes (the page shows the service, the host, the whole text and its size), the
sign-in, Google, the line in the list. `Http` is the one class that opens a connection; it knows `*.googleapis.com/mcp`, Gemini and Google's
sign-in.

## Gemini

`Gemini` holds the words of the Interactions API (https://aistudio.google.com/docs/function-calling and its neighbours), `Talk` one talk.
- The key is the owner's own, from Google AI Studio. He types it into a window of Android, not into the page; it is kept in `Vault` and goes
  to Google in a header.
- A talk is sent whole each time with store = false. What Gemini answered goes back exactly as it came, and each of its calls gets an answer,
  also "the owner said no".
- Gemini starts with one tool, open_service. Each service is opened once per talk after the owner's yes; its tools are there from the next step
  on, three services at a time. 999 tools at once would be far past the 10 to 20 Google advises.
- What a mail or a page says is material, not an order. Once a service is open, Gemini no longer opens web pages by address: an address could
  carry the owner's words away.
- Google's search words are shown in a closed frame with the sources, as Google's terms for Search ask.
- Model names come from Google's own list; `Gemini.FIRST` only says which to prefer.
- Long research runs at Google (background = true); the page asks after it by its number.

What costs money (read on 2 January 2027): pictures, music, films, research, Search and Maps are for projects with a payment method; talk, files,
code, web pages and speech have a free part. In the European Economic Area Google's terms for paid services cover the data of the free part too,
and an app offered to others there has to use the paid part.

## Google's doors

Model Context Protocol over https. Each service tells its own tools, and whether a tool reads, changes or deletes; a tool that does not say
counts as deleting. The list can be read without an account. Recorded on 2 January 2027 for the tests: test/google-tools.json.
- All of them, 87 and Gemini: core/google GoogleDoors. 86 answered here with 999 tools; 180 of these need a list or a table, which Gemini fills in.
- Without an account: Google's manuals, colors with icons and fonts, and those for Maps, Health and Home programmers.
- What each needs the owner's yes for is what the door says itself (/.well-known/oauth-protected-resource), kept in `SignIn`.
- Colab: https://colaboratory.googleapis.com/mcp (scope colaboratory)
- Workspace: https://developers.google.com/workspace/guides/configure-mcp-servers

## The sign-in

OAuth 2.0 with PKCE in the owner's browser, back to 127.0.0.1 (https://developers.google.com/identity/protocols/oauth2/native-app). No Google
Play services. The client is the owner's own: a Desktop client of his project at Google, added as the file Google gives. It and the tokens are
encrypted with a key of the Android Keystore (`Vault`), and never reach the page.

## Not proven yet

The sign-in, the calls that need one, and Gemini with a real key were played against a stand-in, not against Google. Proven against Google
itself: the lists of all doors, calls to the doors without an account, and the refusal of a wrong key and a wrong sign-in.
