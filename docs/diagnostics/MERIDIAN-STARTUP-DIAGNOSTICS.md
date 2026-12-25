# Meridian startup diagnostics

Temporary diagnostic branch: `debug/startup-instrumentation-20261225`
Base: `c8319688c5a417c1eaaaa0adf4a4d15cc8b3aa94`

This branch adds instrumentation only. It does not change application decisions, data formats, Core operations, queue ordering, or retry behavior.

## Captured evidence

- Android WebView page start, commit-visible, finish, main-frame/resource errors, HTTP errors, renderer loss.
- `AssetOrigin.load()` decision: migration skipped because the persisted state is `DONE`, or migration started at `EXPORT`/`IMPORT`.
- Origin migration export/import page transitions, verification result, fallback reason, and cumulative per-entry staging/read-back timings (sampled every 16 entries).
- JavaScript console messages, including uncaught errors and unhandled promise rejections.
- First DOM mutation under `#main` / `#app`, and the next animation frame.
- Library queue flush and each Library put call, with elapsed time and remaining queue count.
- Parallel/NullCloud/Chat/Gaming all receive the same early document instrumentation.
- Client-side duration and exact method/namespace for each Core WORK-lane Binder request. These are client-observed IPC wall times, not internal Core handler timings.

## Build the diagnostic APKs

The app workflows expose `workflow_dispatch`. In GitHub Actions, select branch
`debug/startup-origin-state-20261225` and run the `chat`, `parallel`, and
`nullcloud` workflows individually. Download each workflow's `meridian-<app>`
artifact. The artifact includes an unsigned APK and a throwaway-key test APK.

Do not install the throwaway-key APK over an existing production install: its
signature will not match the family key. Sign the unsigned APK locally with the
existing family signing workflow on the owner's device, keeping the family key
private. Do not clear app data or Library storage.

## Phone capture

Build and install only the three affected apps from this branch using the existing single-app build workflow. Do not run the release script.

Capture logs with:

```sh
adb logcat -c
# launch each app once, wait at least 12 seconds
adb logcat -d -v threadtime -s MeridianBootWeb:I MeridianBootCore:I MeridianBootOrigin:I '*:S' > ~/storage/downloads/meridian-startup-webview.log
```

Also capture all logs for Core-side correlation:

```sh
adb logcat -d -v threadtime > ~/storage/downloads/meridian-startup-full.log
```

Do not clear app data or Library storage. Cold-start each app separately and keep Core running. For each app, record the first visible frame, then leave it open for 12 seconds.

## Reading the result

- `page_finished` without `first_main_mutation`: page scripts completed but app did not populate its main root.
- `js_error` or `unhandled_rejection`: exact source/line or stack is the first target.
- `library_flush_start` without `library_flush_end`: a synchronous Library/Core call is still blocking.
- `library_put_end ms=...`: exact per-card JS call duration.
- `MeridianBootCore work_call method=... ns=... ms=...`: client-side duration and exact WORK method/namespace.
- `MeridianBootOrigin origin_decision ... action=skip_migration`: migration is already DONE; this path cannot explain that app's current startup delay.
- `MeridianBootOrigin origin_decision ... action=run_migration`: migration is active; `origin_put` and `origin_check` report sampled cumulative storage/verification time.
- `origin_fallback`: migration failed or stalled and the app returned to the old `file://` page.
- `renderer_gone` or main-frame resource error: WebView/asset path failure rather than a normal slow render.

The branch does not claim a final root cause. Internal Core handler timing still requires matching Core-side logs or a dedicated Core instrumentation pass.
