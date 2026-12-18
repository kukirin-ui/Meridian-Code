# Net switch: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (station import/ownership scan).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: `PinnedHttpsTest` (HTTPS CONNECT tunnel, public IP classification and HTTP rejection), plus consuming-station integration tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. The internet switch and DNS-pinned public HTTPS transport: Android/Java code compiled into consuming apps. Public cleartext HTTP is never enabled; only loopback cleartext remains allowed.  
   Checked by: JVM `PinnedHttpsTest`. Release gate still pending: consuming app builds and on-device HTTPS/SNI verification (not run in this environment).


4. The hard-offline flag must never be reported as active from a stored preference alone; it requires Android VPN consent, an established tunnel, and state reconciliation on revoke/destroy.
   Checked by: Core's `bridge-contract-test.js` source contract; Android consent, foreground notification, start/stop/revoke and route integration still require a device test.


5. If Core is installed, an unreadable or malformed master switch must deny internet access; only an absent Core may default the family master gate to on.
   Checked by: NetMasterPolicyTest; Android provider integration test still required.


6. Hard-offline default routes must exclude local IPv4 private/link-local/multicast/limited-broadcast and IPv6 private/link-local/multicast ranges on Android 13+; the tunnel must not blackhole local-device traffic.
   Checked by: VpnRoutePolicyTest; Android VPN routing test still required.


7. The VPN service must promote to a foreground service with an ongoing notification before establishing the tunnel; on Android 14+ use the eligible `systemExempted` VPN type. The service must independently re-check consent and opt out of unsupported always-on mode.  
   Checked by: Core `bridge-contract-test.js` manifest/service contract; Android 14+ runtime validation still required.

8. The shared page state must report `online=false` and block external requests whenever Core's observed `net.hard` state is true, regardless of app/master switches; local loopback remains allowed.  
   Checked by: `phone/net-switch/test/hardofflinenetstate-test.js`.
