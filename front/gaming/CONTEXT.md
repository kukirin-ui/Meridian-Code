# Gaming

Meridian Gaming is the gaming dashboard loaded from `front/gaming/web/index.html`. Gaming owns the mobile game-performance experience and its Home, Hardware, System, Battery, Security, Tools, Support and Settings views, including benchmark UI, Smart Gaming, tuning and Isolate. The shared Android screen is `front/shell`'s `MainActivity`; this station contributes `GamingShell`, `GamingPhone`, `GameScan`, and the standalone profile watcher. The benchmark, speed-test, bubble, network, profile-plan, and common phone readers remain in their owning stations.

- Kind: app · state: built · after: front/shell, phone/apps, phone/device-actions, hardware/task-killer, hardware/system, hardware/battery, third/qrcodegen, hardware/bench, hardware/net-speed, hardware/game-bubble, hardware/network, hardware/profiles · web after: steps, theme, kernel/clock, kernel/page, media/diagram
- Web dependencies: theme, kernel/page, phone/elevation (from `web_after` in `station.json`).

`station.json` is authoritative for the Java dependency graph. Gaming does not own or duplicate the shared shell, app/device-action bridges, killer, phone reader, battery reader, benchmark engine, network reader, speed-test implementation, bubble, or profile plan.

## Android behavior

- `GamingShell` tracks per-Activity `GamingPhone` sessions in `Map<Activity, Session>` (preventing recreate races) and is the single authoritative owner attaching `GameScan` as `window.MeridianGames`.
- `GameScan` lists launcher-visible activities and labels Android's game category/flag when package metadata provides it. This is not a complete list of every installed package or proof that an app is currently running.
- The standalone watcher uses `UsageStatsManager` activity events. It rebuilds active activity state on startup, then consumes incremental events; a resumed activity remains active until its matching pause/stop event rather than expiring after 60 seconds. A null UsageStats result is treated as unknown, not as evidence that no game is active. Usage Access is required. Device-shutdown events clear all reconstructed activities so stale pre-reboot foreground state cannot survive a reboot.
- A profile package is marked current only after its apply pass succeeds; transient apply failures remain eligible for the next polling retry. The watcher stops rescheduling its poll after the watch preference is disabled.
- The standalone watcher is on-demand and uses a foreground service. Display changes require Modify System Settings; DND and overlay behavior require their respective access. If restoration cannot complete, the saved owner-settings snapshot is retained rather than overwritten.
- When Core is connected, Core's `GameWatch` is the only profile watcher. Gaming's page turns off its standalone watcher; the regression test checks this ownership boundary.
- Standalone Game Mode records the current mode reported by `cmd game list-modes` before applying performance mode, then restores that mode when the command is available. Older snapshots without a recorded mode fall back to standard. Core's `hardware/profiles/GamePosture.applyCmd()` is a different contract and is not called by this standalone watcher.

## Measurement boundaries

- The shared `hardware/game-bubble` service attempts live frame-rate measurement using `dumpsys gfxinfo framestats`, a `gfxinfo` text fallback, and SurfaceFlinger time statistics. It needs the Core/Shizuku/root shell path. `FrameStatsParser` now reads the named `FrameCompleted` column, and the overlay cancels local shell workers on hide/restart. SurfaceFlinger exact-layer/capture semantics and device validation remain open; do not present numeric output as device-validated FPS.
- Without the privileged shell path, the bubble reports `Display Hz`. This is the display refresh rate, not game FPS.
- Core's `hardware/profiles/GamePosture` flight recorder separately captures per-layer SurfaceFlinger frame timestamps when the target layer is found. That is frame-time evidence, not an FPS cap.
- `hardware/profiles` can apply an FPS cap as a profile setting. A requested cap is not a measured live FPS value.
- The speed test is an external Cloudflare transfer test, not offline phone telemetry. `hardware/net-speed` owns the active HTTP connection and disconnects it when Gaming calls Stop; `SpeedRunGate` separately prevents stale publication and overlapping workers.

Package: `com.meridian.shell.gaming`. Version code: 52 (above the legacy app's 51).
