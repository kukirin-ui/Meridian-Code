# Elevation: rules

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails).
2. Keeps its own files only in its own folder: conf/, data/, log/ here.  
   Checked by: tools/check/check.py.

## Its own

1. Only an app signed with the family key reaches the helper (signature permission com.meridian.permission.ELEVATION),
   and every helper request carries the token the helper was started with.  
   Checked by: TokenCheckTest; the permission is in Core's manifest.
2. Only the phone's own debugging port on this device is used (loopback, a port Android announced).  
   Checked by: DebugPortPolicyTest.
3. A failure is reported as what happened (refused, not paired, wireless debugging off), never as a guess.  
   Checked by: LinkFailureTest.
4. App priority changes only what the shell user may change, and "normal" puts it all back.  
   Checked by: AppPriorityTest.
5. The helper's "read" and "write" requests touch only a file whose canonical path (every link resolved) is under
   /sys/ or /proc/sys/, never through a shell, never create a file, and write only a value of 1 to 64 of
   A-Z a-z 0-9 _ . , : @ + space and -.  
   Checked by: gradle :phone:elevation:test (SysFileTest)
6. Core gives MANAGE_VIRTUAL_MACHINE and USE_CUSTOM_VIRTUAL_MACHINE only to Parallel and only when Parallel itself asks
   (typed operations vm.grant and vm.revoke, fixed text, no argument).  
   Checked by: gradle :phone:elevation:test (OpsTest onlyParallelIsGivenItsTwoVmPermissions)
7. SurfaceFlinger timestats capture is exposed only through fixed no-argument enable/dump/disable operations; no caller-supplied command or flags.  
   Checked by: ScriptsTest catalog completeness, exact command text and sh -n validation.
8. Pairing is one-shot and cancellable: cancellation invalidates queued attempts, stops discovery, closes the active pairing socket and never calls success after cancellation. `PairingOutcome` must serialize cancel/fail/succeed; never set the paired state after a cancelled transition.  
   Checked by: `PairingOutcomeTest` and `pairing-lifecycle-test.js`; device pairing test remains required.
9. Every SPAKE2/native and TLS pairing secret has one owner and a cleanup path on success, failure and cancellation; JNI temporary buffers are cleansed before return.  
   Checked by: pairing-lifecycle-test.js; Gradle/native build and device pairing remain required.
10. Binder caller identity is accepted only when Android resolves the calling UID to exactly one package. Shared/ambiguous UIDs fail closed; never authorize using packagesForUid()[0].  
    Checked by: CallerIdentityTest (null, empty, blank and multi-package cases).


5. Never expose raw shell/helper controls to every family app merely because it holds the family signature permission. Raw Binder controls are Core-UID-only; typed sysfs and VM operations must enforce the originating package. Sysfs and VM cache controls are Core/Gaming/Parallel only; catalog scripts are scoped to Gaming or Parallel by operation family. User-confirmed shell remains behind CoreAsync's native one-shot dialog.
   Checked by: ElevationPolicyTest, OpsTest.sysfsAccessIsRestrictedToCoreAndGaming, OpsTest.dropCachesIsRestrictedToCoreAndParallel.
