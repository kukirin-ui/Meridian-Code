# Game bubble

every reading of the phone, read once in Core and given to the apps (Gaming shows them): game bubble.

- Kind: service · state: built · after: -

## Files

Gaming's overlay bubble over a game (GameBubbleService: FPS, the kill list, the refresh guide) and the shell runner it and the profile watch use (ShellRun: Core's elevation first, then rish, Termux, su). Moved from front/gaming; the bubble now opens the app's own launcher instead of naming Gaming's MainActivity.

- `src/android/java/com/meridian/shell/GameBubbleService.java`
- `src/android/java/com/meridian/shell/ShellRun.java`

## FPS measurement contract

- `gfxinfo framestats` is parsed by the `FrameCompleted` column name from its actual header. Do not assume a fixed column index across Android versions or FrameTimeline layouts.
- Invalid, duplicate, non-increasing, incomplete or too-short samples produce no FPS value; the UI may then use the separately labelled fallback path.
- `FrameStatsParser` is the single parser implementation. Regression fixtures cover the legacy 14-column layout and a 17-column FrameTimeline-style layout.
- SurfaceFlinger timestats layer selection/capture and in-flight worker cancellation remain separate open work; no device-validated FPS claim is made by this parser change.

## Probe lifecycle contract

- The four-second overlay tick is single-flight; it never creates another FPS worker while a previous probe is still active.
- Hiding, destroying or retargeting the bubble invalidates the probe generation, disconnects its owned local shell process, interrupts the worker and suppresses late UI publication.
- `ShellProcessCancellation` owns at most one local process. `ShellRun` uses a bounded wait, terminates timed-out work and drains output off the service thread.
- Core's synchronous elevation Binder transaction cannot be forcibly terminated by the local process token; late results are still suppressed after cancellation. Physical Binder/device lifecycle validation remains required.
