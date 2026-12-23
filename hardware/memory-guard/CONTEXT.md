# Memory guard

Core reads memory once and gives the readings to the apps. With Samsung RAM Plus enabled, valid active swap is included in the combined capacity used for pressure decisions; physical and combined free shares are both published.

- Kind: service · state: built · after: kernel/json, bus/ports, core/work, care/survival, care/pulse, kernel/detector, core/ledger · web after: front/chat-kit, task-killer, kernel/page, phone/elevation

## The Governor (who gets the phone)

Merged here on 19 Dec 2026 (it was briefly core/governor): the Memory guard already said how tight memory is; the
Governor decides which heavy job gets the phone.

- `Governor` (pure, GovernorTest), like a cluster scheduler sized to one phone: ranks (the owner's action, Aurora, a
  model, a game, a build, a download, indexing, upkeep); RAM up to 85 % minus other apps; big cores counted; the GPU and
  the microphone have one holder; a job that does not fit pauses lower-ranked jobs that can pause, never a build
  half-way; from 45 °C heavy work waits, from 52 °C models too; a low battery holds back heavy work and downloads; a
  network job waits for Wi-Fi unless mobile data is allowed. Answers: granted, queued (why), refused (why).
  A model test (Termux job kind `test`: Speed test, AutoTune, the live window) has the phone to itself: indexing steps aside, and
  no model, build or download starts until it ends; the owner's own action and Aurora's voice still go on.
- `CoreGovernor` (Android) reads memory, battery, network, `MemoryGovernor`'s level (`NORMAL`/`LOW`/`CRITICAL`) and the
  `HEAT` shift detector when it decides; `Governor.shed()` pauses idle pausable leases (such as secondary model ports
  where `Residency.idle > 0`, stopped through `CorePorts.stopIfIdle` -> `engine/stop-port`) while sparing busy or
  non-pausable ports with cooldown. `GovernorProbe` puts it on the Board; the page asks `gov.state`. All heavy jobs in Core (model wake, Aurora mic/voice/model downloads, model/APK/setup downloads,
  indexing/refresh, Termux builds/self-tests, and Caretaker/Maintenance upkeep) ask it (see `docs/history/reviews/GOVERNOR-INVENTORY.md`).
