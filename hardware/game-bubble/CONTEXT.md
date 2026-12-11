# Game bubble

every reading of the phone, read once in Core and given to the apps (Gaming shows them): game bubble.

- Kind: service · state: planned · after: -

## Files

Gaming's overlay bubble over a game (GameBubbleService: FPS, the kill list, the refresh guide) and the shell runner it and the profile watch use (ShellRun: Core's elevation first, then rish, Termux, su). Moved from front/gaming; the bubble now opens the app's own launcher instead of naming Gaming's MainActivity.

- `src/android/java/com/meridian/shell/GameBubbleService.java`
- `src/android/java/com/meridian/shell/ShellRun.java`
