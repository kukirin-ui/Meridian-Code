

`src/android`: Net (`window.MeridianNet`, the app's internet switch), moved unchanged from the old shared Java.

`src/main/java/com/meridian/port/PinnedHttps.java`: shared public-HTTPS transport. It resolves every DNS answer, rejects non-public/special-use IP ranges, and pins the connection through a one-request loopback CONNECT proxy. TLS remains end-to-end to the original host; public cleartext HTTP is not supported.


## Integration status

The per-app network switch is active through `MeridianNet`. The hard-offline VPN implementation exists in `CoreVpn`, including IPv4/IPv6 default routes and local IPv4 exclusions on Android 13+, but the Core composition currently exposes only `net.probe`: no Core route requests `VpnService.prepare`, starts/stops the VPN, or synchronizes `Suite.netHard` with actual service state. Do not treat the persisted `net.hard` value as enforcement until that consent/lifecycle path is wired and device-tested.


The family master network gate is fail-closed when Core is installed: an unavailable/malformed Core setting denies internet access. Only a genuinely absent Core falls back to the app-local switch.


When the hard-offline tunnel is active on Android 13+, `VpnRoutePolicy` excludes IPv4 private/link-local/multicast and IPv6 ULA/link-local/multicast/loopback ranges, preserving local discovery and device-to-device routes.
