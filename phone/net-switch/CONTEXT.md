

`src/android`: Net (`window.MeridianNet`, the app's internet switch), moved unchanged from the old shared Java.

`src/main/java/com/meridian/port/PinnedHttps.java`: shared public-HTTPS transport. It resolves every DNS answer, rejects non-public/special-use IP ranges, and pins the connection through a one-request loopback CONNECT proxy. TLS remains end-to-end to the original host; public cleartext HTTP is not supported.
