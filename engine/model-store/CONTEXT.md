# Model store

the model ports: model store.

- Kind: service · state: built · after: kernel/json · web after: front/chat-kit, kernel/clock, kernel/page, kernel/text, phone/net-switch, phone/termux-jobs

    HfClient     (src/main) Hugging Face search and file lists from the old shell's smali (package a: g, e, f, c, d), tested
                 against a stand-in server
    HfBridge     (src/android) the page's hfSearch and hfFiles events

The old size label here (fits / tight / too_big: size x 1.1 + 350 MiB against 55 % and 80 % of the phone's RAM) is a
second memory rule beside engine/fit; it is kept word for word for the page and listed in the duplicate list kept during the move, removed on 2026-12-14 to
be merged into engine/fit. Not carried over: hfDownload, hfDelete, hfUse, hfInfo, hfOpen, hfCancel, hfSetToken (no page
calls them).

The Android HfBridge receives the VPN-active and network-allowed predicates from Chat's composition root. It does not own or duplicate network policy; Hugging Face requests are refused before dispatch when the shared gate is closed.
