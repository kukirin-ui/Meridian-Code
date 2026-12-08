# Files

what Android and Termux give: files.

- Kind: service · state: planned · after: -

    HomeFiles    the path check (MainActivity.i) and the commands of entries, makeDir, readFile, writeFile, from the old
                 Chat shell's smali, word for word
    FilesBridge  (src/android) those calls through TermuxBridge.runNow, and the attachment picker (AttachPick,
                 AttachReader, request 0x1c87)

Not carried over: removePath, renamePath and savePdf (no page calls them).
