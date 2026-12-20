# Net switch

- Kind: service · state: built · after: bus/ports · web after: cloud/platforms, front/chat-kit, kernel/page, kernel/text

`src/android`: Net (`window.MeridianNet`, the app's internet switch), moved unchanged from the old shared Java.

`src/main/java/com/meridian/port/PinnedHttps.java`: shared public-HTTPS transport. It resolves every DNS answer, rejects non-public/special-use IP ranges, and pins the connection through a one-request loopback CONNECT proxy. TLS remains end-to-end to the original host; public cleartext HTTP is not supported.


## Integration status

The per-app network switch is active through `MeridianNet`; the family master gate is fail-closed when Core is installed. `PinnedHttps` owns the shared public-HTTPS transport.

Core's hard-offline feature is an explicit, owner-initiated Android `VpnService` lifecycle:
- Core requests `VpnService.prepare()` and starts the service only after Android returns `RESULT_OK`.
- The service independently checks consent before establishing the tunnel.
- It promotes itself to a foreground service with an ongoing notification. Android 14+ uses the `systemExempted` foreground-service type reserved for eligible VPN apps.
- `CoreVpn.onRevoke()`, explicit stop and service destruction close the TUN descriptor and publish the observed inactive state.
- `SettingsApi` stores only the service's observed state; the public `mind.suite` route cannot directly set `net.hard`.
- The shared `MeridianNetState` / `MeridianOffline` page API treats `net.hard=true` as offline even when per-app and family master switches are on. Loopback, private/link-local IPv4, ULA/link-local/multicast IPv6, limited broadcast and `.local` mDNS destinations remain allowed by the page gate; external internet requests report the hard-offline reason before attempting a connection. Android versions before API 33 still cannot provide the same VPN route exclusions, as shown in Core's warning.
- The service opts out of Android always-on mode. Meridian exposes explicit enable/disable controls in Core's Network panel instead.

The tunnel drops routed traffic for the family app packages and Termux. Loopback remains outside the VPN. On Android 13+, `VpnRoutePolicy` excludes IPv4 private/link-local/multicast/limited-broadcast and IPv6 ULA/link-local/multicast/loopback ranges. Earlier Android versions do not provide the same `excludeRoute` API; Core warns about this limitation.

This implements the source-level consent, lifecycle, state and foreground-service contract. Real-device validation is still required for Android consent, service promotion, revoke, route exclusions, notification behavior and coexistence with another VPN.

Official platform references:
- https://developer.android.com/reference/android/net/VpnService
- https://developer.android.com/develop/connectivity/vpn
- https://developer.android.com/about/versions/14/changes/fgs-types-required

The family master network gate is fail-closed when Core is installed: an unavailable/malformed Core setting denies internet access. Only a genuinely absent Core falls back to the app-local switch.


When the hard-offline tunnel is active on Android 13+, `VpnRoutePolicy` excludes IPv4 private/link-local/multicast and IPv6 ULA/link-local/multicast/loopback ranges, preserving local discovery and device-to-device routes.

Native Java clients call the same Net.check / Net.allowed policy before connecting. It includes the observed hard-offline state and delegates local-host classification to VpnRoutePolicy.localHost; a separate Java client must not reimplement app/master/hard logic.
