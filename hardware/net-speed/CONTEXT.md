# Net speed

every reading of the phone, read once in Core and given to the apps (Gaming shows them): net speed.

- Kind: service · state: built · after: -

## Files

Gaming's speed test: ping (the lowest of three small downloads), down (2 MB) and up (256 KiB to Cloudflare) (GamingSpeed). Moved from front/gaming unchanged.

- `src/android/java/com/meridian/shell/GamingSpeed.java`

## Cancellation contract

- `SpeedTestCancellation` owns the active `HttpURLConnection` for one run. Stop marks the run cancelled and disconnects the active connection; each phase checks cancellation before and after blocking operations.
- `GamingSpeed.measure(token)` passes the same cancellation owner through warmup, ping samples, download and upload. The no-argument method remains as a compatibility wrapper.
- `front/gaming` owns UI/run lifecycle only. It must not implement a second HTTP speed-test worker or socket cancellation engine.
- Regression coverage: `src/test/java/com/meridian/shell/SpeedTestCancellationTest.java` verifies active disconnect, cancellation-before-track and completed-connection cleanup.
