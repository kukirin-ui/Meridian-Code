# Files

Android and Termux file access for Chat.

- Kind: service · state: built · after: phone/termux-jobs · web after: front/chat-kit, kernel/text, voice/aurora

## Responsibilities

- `HomeFiles`: validates paths and builds the established Termux-home file commands.
- `FilesBridge`: forwards file operations through `TermuxBridge.runNow`, owns the Android attachment picker and reads picked/shared attachments.
- Picked/shared attachments are capped at 10 MiB, read on a bounded worker queue, and delivered as `attach-picked` events on the main thread.
- `FilesBridge.close()` is the owner teardown contract: it is idempotent, closes the currently active provider InputStream, interrupts pending reads and suppresses callbacks after closure. The Activity that owns the bridge calls it from `ChatShell.destroy()`.

## Validation

- JVM HomeFiles tests cover path containment and command compatibility.
- `node tools/check/test_stations.js phone/files` runs `test/files-bridge-test.js` for bounded queue, size cap, main-thread callback and teardown source contracts.
- Android picker/provider permission and Activity lifecycle behavior still require device verification.
